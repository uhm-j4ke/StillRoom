# Publishing Stillroom updates

Stillroom uses Sparkle 2.9.6 for manual update checks on Intel macOS Catalina 10.15 and Apple silicon macOS Big Sur 11.0 and later. In a build configured for updates, choose **Stillroom → Check for Updates…** after saving open edits. Sparkle verifies the Ed25519 signature before extracting the ZIP. The update feed is in [updates/appcast.xml](updates/appcast.xml). GitHub Releases hosts the DMG for manual installation and the ZIP for Sparkle.

## Configure the repository once

On a trusted Mac, run `scripts/fetch-sparkle.sh` and use `bin/generate_keys` in the directory it prints. Save the public key as the GitHub Actions repository variable `SPARKLE_PUBLIC_KEY`. Export the private key with `bin/generate_keys -x` using the file path shown by `bin/generate_keys --help`, then upload the file as the repository secret `SPARKLE_EDDSA_PRIVATE_KEY`. Keep a protected backup of the key. Keep the private key out of Git, chat and release artifacts.

## Build and release

1. Update `CFBundleShortVersionString` and increase `CFBundleVersion` in `mac/Info.plist`. Push the release source to `main`.
2. In GitHub Actions, run **Build and publish Stillroom** with **publish** off to check the universal build, targets and signature validation without using the release key.
3. Run with **publish** on. The job signs the update ZIP, creates the DMG, verifies the public downloads and publishes the appcast to `main`.
4. Confirm the manual installer opens on a real Mac. Install the previous update-enabled version on a supported Mac, open a saved Word document and a presentation, and use **Check for Updates…** to verify installing, relaunching and restoring those tabs. Run this on Catalina before distributing a new build as Catalina-tested.

The first Sparkle-enabled release must be installed manually. Version 0.3.0 has no updater. Each subsequent release uses the same Sparkle key. The workflow uses ad-hoc Apple code signing. For external distribution, use `STILLROOM_SIGNING_IDENTITY` with a Developer ID Application identity on the release Mac and notarize and staple the app and DMG before publishing.

If the download is published and the appcast push fails, download the release ZIP and verify it matches the one signed by the job. Rerun `scripts/make-appcast.py` against the latest `main` with the archive, public key and `bin/sign_update` output. Commit the resulting feed without changing the existing tag or assets.
