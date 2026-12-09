import base64
import importlib.util
import os
import plistlib
import subprocess
import tempfile
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location("make_appcast", ROOT / "scripts/make-appcast.py")
APPCAST = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(APPCAST)


class AppcastTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.openssl = os.environ.get("STILLROOM_OPENSSL", "openssl")
        self.key = self.root / "key.pem"
        self.openssl_run("genpkey", "-algorithm", "Ed25519", "-out", self.key)
        der = self.openssl_run("pkey", "-in", self.key, "-pubout", "-outform", "DER")
        self.public = base64.b64encode(der[-32:]).decode()
        self.feed = self.root / "appcast.xml"
        self.feed.write_text("<rss version='2.0'><channel><title>Stillroom</title></channel></rss>")

    def openssl_run(self, *args):
        return subprocess.run(
            [self.openssl, *args], check=True, capture_output=True,
        ).stdout

    def package(self, version="0.4.0", build="4", **overrides):
        archive = self.root / f"Stillroom-{version}-macOS.zip"
        info = {
            "CFBundleIdentifier": "com.stillroom.office",
            "CFBundleShortVersionString": version,
            "CFBundleVersion": build,
            "LSMinimumSystemVersion": "10.15",
            "SUFeedURL": APPCAST.FEED_URL,
            "SUPublicEDKey": self.public,
            "SUVerifyUpdateBeforeExtraction": True,
        }
        info.update(overrides)
        with ZipFile(archive, "w") as file:
            for name, contents in {
                "Info.plist": plistlib.dumps(info),
                "MacOS/Stillroom": b"test app executable",
                "Frameworks/Sparkle.framework/Versions/B/Sparkle": b"test framework",
            }.items():
                file.writestr(APPCAST.BUNDLE + name, contents)
        return archive

    def signed_metadata(self, archive):
        signature = self.openssl_run("pkeyutl", "-sign", "-rawin", "-inkey", self.key, "-in", archive)
        signature = base64.b64encode(signature).decode()
        file = self.root / "signature.txt"
        file.write_text(f'sparkle:edSignature="{signature}" length="{archive.stat().st_size}"\n')
        return file

    def update(self, archive, metadata=None):
        APPCAST.update_feed(
            self.feed, archive, metadata or self.signed_metadata(archive), self.public, self.openssl,
        )

    def test_publish_and_retry_exact_archive(self):
        archive = self.package()
        self.update(archive)
        previous = self.feed.read_bytes()
        self.update(archive)
        self.assertEqual(previous, self.feed.read_bytes())
        item = ET.parse(self.feed).find("channel/item")
        self.assertEqual("4", item.findtext(APPCAST.sparkle("version")))
        self.assertEqual("10.15", item.findtext(APPCAST.sparkle("minimumSystemVersion")))
        self.assertEqual(
            APPCAST.REPOSITORY + "/releases/download/v0.4.0/Stillroom-0.4.0-macOS.zip",
            item.find("enclosure").get("url"),
        )

    def test_reject_tampered_file(self):
        archive = self.package()
        metadata = self.signed_metadata(archive)
        original = archive.read_bytes()
        archive.write_bytes(original[:-1] + bytes([original[-1] ^ 1]))
        with self.assertRaisesRegex(ValueError, "signature verification failed"):
            self.update(archive, metadata)
        self.assertIsNone(ET.parse(self.feed).find("channel/item"))

    def test_rejects_untrusted_bundle_and_nonincreasing_versions(self):
        with self.assertRaisesRegex(ValueError, "Incorrect bundle setting SUPublicEDKey"):
            self.update(self.package(SUPublicEDKey="some-other-key"))
        self.update(self.package())
        with self.assertRaisesRegex(ValueError, "must increase"):
            self.update(self.package(version="0.4.1", build="4"))
        self.update(self.package(version="0.4.1", build="5"))
        builds = [item.findtext(APPCAST.sparkle("version")) for item in ET.parse(self.feed).findall("channel/item")]
        self.assertEqual(["5", "4"], builds)


if __name__ == "__main__":
    unittest.main()
