#!/usr/bin/env python3
"""Verify a signed Stillroom ZIP and add its release to the Sparkle feed."""

import argparse
import base64
import binascii
import email.utils
import plistlib
import re
import subprocess
import tempfile
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from zipfile import ZipFile

SPARKLE = "http://www.andymatuschak.org/xml-namespaces/sparkle"
REPOSITORY = "https://github.com/uhm-j4ke/StillRoom"
FEED_URL = "https://raw.githubusercontent.com/uhm-j4ke/StillRoom/main/updates/appcast.xml"
BUNDLE = "Stillroom.app/Contents/"
ED25519_SPKI_PREFIX = bytes.fromhex("302a300506032b6570032100")


def sparkle(name):
    return f"{{{SPARKLE}}}{name}"


def decode_key(encoded, length, label):
    if not isinstance(encoded, str):
        raise ValueError(f"Missing {label}")
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise ValueError(f"Invalid {label}") from exc
    if len(raw) != length or base64.b64encode(raw).decode() != encoded:
        raise ValueError(f"Invalid {label}")
    return raw


def sign_metadata(path, size):
    fragment = path.read_text(encoding="utf-8").strip()
    enclosure = ET.fromstring(f'<enclosure xmlns:sparkle="{SPARKLE}" {fragment}/>')
    if enclosure.get("length") != str(size):
        raise ValueError("Signer reported an incorrect archive size")
    signature = enclosure.get(sparkle("edSignature"))
    return signature, decode_key(signature, 64, "archive signature")


def verify_signature(archive, public_key, signature, openssl):
    with tempfile.TemporaryDirectory() as directory:
        key_path = Path(directory, "key.der")
        signature_path = Path(directory, "signature")
        key_path.write_bytes(ED25519_SPKI_PREFIX + public_key)
        signature_path.write_bytes(signature)
        result = subprocess.run(
            [
                openssl, "pkeyutl", "-verify", "-pubin", "-keyform", "DER",
                "-inkey", str(key_path), "-rawin", "-in", str(archive),
                "-sigfile", str(signature_path),
            ],
            capture_output=True,
        )
    if result.returncode:
        raise ValueError("Archive signature verification failed: " + result.stderr.decode().strip())


def release_metadata(archive, public_key):
    with ZipFile(archive) as file:
        info = plistlib.loads(file.read(BUNDLE + "Info.plist"))
        for member in ("MacOS/Stillroom", "Frameworks/Sparkle.framework/Versions/B/Sparkle"):
            file.getinfo(BUNDLE + member)
    expected = {
        "CFBundleIdentifier": "com.stillroom.office",
        "LSMinimumSystemVersion": "10.15",
        "SUFeedURL": FEED_URL,
        "SUPublicEDKey": public_key,
        "SUVerifyUpdateBeforeExtraction": True,
    }
    for field, value in expected.items():
        if info.get(field) != value:
            raise ValueError(f"Incorrect bundle setting {field}")
    version = info.get("CFBundleShortVersionString", "")
    build = info.get("CFBundleVersion", "")
    if not re.fullmatch(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)", version):
        raise ValueError("Expected a stable three-part bundle version")
    if not re.fullmatch(r"[1-9][0-9]*", build):
        raise ValueError("Expected a positive integer bundle build")
    if archive.name != f"Stillroom-{version}-macOS.zip":
        raise ValueError("Archive filename does not match the bundle version")
    return version, build


def update_feed(feed, archive, signature_file, expected_key, openssl):
    public_key = decode_key(expected_key, 32, "Sparkle public key")
    size = archive.stat().st_size
    signature_text, signature = sign_metadata(signature_file, size)
    verify_signature(archive, public_key, signature, openssl)
    version, build = release_metadata(archive, expected_key)
    url = f"{REPOSITORY}/releases/download/v{version}/{archive.name}"
    enclosure_attrs = {
        "url": url, "length": str(size), "type": "application/zip",
        sparkle("edSignature"): signature_text,
        sparkle("installationType"): "application",
    }

    ET.register_namespace("sparkle", SPARKLE)
    tree = ET.parse(feed)
    channel = tree.getroot().find("channel")
    if channel is None:
        raise ValueError("Appcast does not contain a channel")
    for item in channel.findall("item"):
        previous_build = item.findtext(sparkle("version"), "")
        previous_version = item.findtext(sparkle("shortVersionString"), "")
        if previous_build == build and previous_version == version:
            enclosure = item.find("enclosure")
            if enclosure is not None and enclosure.attrib == enclosure_attrs:
                return
            raise ValueError("This release already exists with a different archive")
        if (int(previous_build) >= int(build) or
                tuple(map(int, previous_version.split("."))) >= tuple(map(int, version.split(".")))):
            raise ValueError("Bundle version and build must increase")

    item = ET.Element("item")
    ET.SubElement(item, "title").text = f"Stillroom {version}"
    ET.SubElement(item, "link").text = f"{REPOSITORY}/releases/tag/v{version}"
    ET.SubElement(item, "pubDate").text = email.utils.format_datetime(datetime.now(timezone.utc))
    ET.SubElement(item, sparkle("version")).text = build
    ET.SubElement(item, sparkle("shortVersionString")).text = version
    ET.SubElement(item, sparkle("minimumSystemVersion")).text = "10.15"
    ET.SubElement(item, "enclosure", enclosure_attrs)
    first_item = channel.find("item")
    index = list(channel).index(first_item) if first_item is not None else len(channel)
    channel.insert(index, item)
    ET.indent(tree, space="  ")
    with tempfile.NamedTemporaryFile(dir=feed.parent, delete=False) as temporary:
        path = Path(temporary.name)
        try:
            tree.write(temporary, encoding="utf-8", xml_declaration=True)
            temporary.flush()
            path.chmod(0o644)
            path.replace(feed)
        finally:
            path.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--feed", type=Path, required=True)
    parser.add_argument("--archive", type=Path, required=True)
    parser.add_argument("--signature", type=Path, required=True)
    parser.add_argument("--public-key", required=True)
    parser.add_argument("--openssl", default="openssl")
    args = parser.parse_args()
    try:
        update_feed(args.feed, args.archive, args.signature, args.public_key, args.openssl)
    except (ValueError, OSError, KeyError, ET.ParseError) as error:
        parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
