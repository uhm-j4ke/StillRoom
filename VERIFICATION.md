# Verification record

## Completed in Codex Cloud

- **Browser interface:** Chromium 156 on Linux, Intel Xeon Platinum 8573C. Tested document editing, link and table insertion, save and reopen, local draft recovery after reload, a malformed Office import with work still open, presentation effects and navigation, slide duplication and reordering, notes and effects persistence, and appearance reset with unchanged slide content.
- **Office packages:** Independent fixtures created by python-docx and python-pptx were imported as editable content. Stillroom exported changed paragraphs and slide text. Independent parsers reopened the resulting packages and validated links, tables, images, shape counts, and notes. XML inspection confirmed a Fade element for the Smart Animate fallback.
- **Native source:** Clang syntax and availability checks passed for an x86-64 macOS 10.15 target with 10.15 SDK headers and an arm64 macOS 11.0 target with 11.3 SDK headers. The shell script parses, and the Info.plist declares deployment targets by architecture.
- **Browser timing:** A synthetic 24-section DOCX with 240 body paragraphs and six images, and a 30-slide PPTX with text, shapes, and images were imported five times each. Median import times were 61.3 ms for DOCX and 82.8 ms for PPTX. Initial load to the visible home heading took 284 ms. Measurements cover local browser behavior on the cloud host. Performance on older Macs and memory or power use remain unmeasured.
- **Renders:** Home, Documents, Presentations and Settings come from the running editor in Chromium. The PDF render uses a sample page in the PDF workspace shell. Native PDFKit and Mac window chrome require a Mac capture.

## Disk image verification

- Cross-compiled and linked Intel and Apple silicon Mac executables, then combined them as a universal Mach-O. The embedded deployment targets are macOS 10.15 for x86_64 and macOS 11.0 for arm64.
- Applied an ad-hoc code signature to the bundle and validated both slices’ code page hashes and bundle resource hashes. Developer ID signing and notarization were outside this packaging pass.
- Built a compressed UDIF disk image with HFS+, Stillroom.app, installation instructions, and a shortcut to Applications. 7-Zip verified the image and partition CRCs. An HFS+ file system check passed after re-extraction, and the extracted app executable matched the signed original byte for byte.

## Pending Mac verification

Mount the disk image and launch the app, then verify Finder association and drag and drop, native dialogs, menu shortcuts, spelling, VoiceOver, page display and search in PDFKit, native printing and PDF export, explicit page breaks, recovery after process termination, failed native writes, and full-screen playback. Open an exported deck in Microsoft PowerPoint to verify effect playback. Verify observable compatibility on Catalina and representative newer systems before general distribution.

## Reproduce the browser and format checks

Serve the app source locally with ``python3 -m http.server 8765 --directory app``. Install Playwright and Chromium for the browser check and python-docx and python-pptx for the independent parser check.

```sh
mkdir -p /tmp/stillroom-fixtures
cp tests/fixtures/* /tmp/stillroom-fixtures/
STILLROOM_FIXTURES=/tmp/stillroom-fixtures node tests/browser.cjs
python3 tests/verify_exports.py /tmp/stillroom-fixtures
```

Set ``STILLROOM_CHROMIUM`` to choose an existing Chromium binary and ``STILLROOM_RENDERS`` to save screenshots to an existing directory.

## Stillroom 0.2 release checks

The document ribbon borrows grouping and tab discoverability from Word. The presentation editor uses the familiar slide outline and canvas workflow, with a dedicated Slide show tab and contextual Picture controls. Stillroom uses its own typography, palette, icons, and panel arrangement. [Microsoft Office ribbon reference](https://support.microsoft.com/en-us/office/show-or-hide-the-ribbon-in-office-d946b26e-0c8c-402d-a0f7-c6efa296b527) · [Microsoft PowerPoint editing reference](https://support.microsoft.com/en-us/office/basic-tasks-for-creating-a-powerpoint-presentation-efbbc1cd-c5f1-4264-b48e-c8a7b0334e36)

The interface audit covers the Home screen, editor tabs, selected picture tools, slide inspector, slideshow, settings, PDF toolbar, and dialogs. It checks button icons, labels, action wiring, click reachability, and overlap. Functional scenarios cover moving and resizing pictures, document picture undo and redo, Home and Resume, slides and effects, close requests with save and cancel, and PDF commands at the native bridge boundary. Chromium and WebKit run on Linux. AppKit window and PDFKit rendering behavior still require a Mac run. The macOS binaries retain the Intel 10.15 and Apple silicon 11.0 minimums.

Use the same local server and Playwright setup as the original browser test to run **tests/refinement.cjs**. Set **STILLROOM_BROWSER=webkit** to run the audit in Playwright WebKit.

## Stillroom 0.3 release checks

- **Build and package.** The universal binary was cross-compiled in Linux. Its Intel slice declares macOS Catalina 10.15 and its Apple silicon slice declares macOS Big Sur 11.0. SDK checks, ad-hoc code hashes, DMG extraction and file checksums passed. A Developer ID signature and Apple notarization are absent.
- **Office I/O.** The regression exercised native bridge requests with a test double and wrote genuine DOCX/PPTX output. Independent Python readers reopened the edited packages. Headless LibreOffice in Cloud converted DOC and PPT in both directions using disposable fixtures. Binary outputs had the OLE compound-document signature and reopened using the converter. The Mac bridge requires an independently installed compatible LibreOffice. No actual Catalina launch or legacy converter invocation on a Mac was performed.
- **Document safety.** The tests covered default Save, legacy in-place Save, Save As conversion, duplicate open detection, two separate unnamed drafts, a changed background tab, a storage failure, externally changed contents, and edits during an asynchronous save. An independent reviewer reproduced delayed close and compatibility approval races. Both rechecks passed. File coordination, native dialogs and failure responses still need a native run.
- **Reader and editor.** Chromium and WebKit exercised display, text search and separate edit handoff, keyboard states, docking, open tabs, custom effects, and editable off-slide objects. The audit confirmed that off-slide objects kept negative PPTX coordinates and were clipped in playback. Reader explicit Word page breaks were checked with a real generated DOCX. Native PDFKit and RTF rendering, macOS trackpad input, accessibility with VoiceOver and exact Word pagination still need hardware tests.
- **Interface evidence.** Screenshots show the running Linux Chromium 156 interface at 1440 × 820 CSS pixels. They cover Home, the top Flat document editor, both side docking positions, Paper and Wood, Blueprint, full-window settings, multiple tabs and recovery, off-slide editing, and Reader. The owner clarified that the regular Stillroom interface was the reference.
- **Performance.** On the Cloud Linux Intel Xeon host, two unnamed browser drafts received distinct recovery snapshots at 60.016 seconds after the scheduler started. In the same run, 3.5 seconds of idle time produced 10 ms of Chromium main-thread task time. The median of 20 new-tab open/close cycles was 16.2 ms, and collected JS heap changed from 2.50 MiB to 2.60 MiB. The existing format benchmark measured median DOCX and PPTX imports of 63.6 ms and 87.4 ms. These are browser measurements, not measurements on the 2017 MacBook Air. Large Office packaging remains synchronous in the editor process. File writes and legacy conversion use native background queues.

### Reproduce the release checks

Run tests/upgrade.cjs, tests/refinement.cjs, tests/browser.cjs and tests/performance.cjs against a local server for app/index.html. The upgrade test uses representative documents in tests/fixtures and an isolated LibreOffice profile. Set STILLROOM_SKIP_LEGACY=1 when the headless converter is unavailable. Set STILLROOM_BROWSER=webkit for the WebKit upgrade pass. Use tests/verify_exports.py against the files generated by tests/browser.cjs.
