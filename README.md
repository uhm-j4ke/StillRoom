# Stillroom

Stillroom is a local office application for macOS. It edits Word documents and PowerPoint presentations and includes a read-only Reader.

## Install and build

Open the DMG from [GitHub Releases](https://github.com/uhm-j4ke/StillRoom/releases), drag Stillroom.app into Applications and launch it from Applications. The app targets Intel macOS Catalina 10.15 and Apple silicon macOS Big Sur 11.0. The Cloud build is ad-hoc signed and has no Developer ID certificate or Apple notarization. It still needs a real Mac launch check.

To build from source, install Xcode or the Apple Command Line Tools, extract the project, and run the build script.

    ./build-macos.sh

The script produces the universal app and a ZIP. Set STILLROOM_ARCH=x86_64 or STILLROOM_ARCH=arm64 to produce a single architecture. The universal build requires an SDK with both targets.

## Use the editors and Reader

- **New document** defaults to DOCX. **New presentation** defaults to PPTX. Save keeps the current format. Choose **Save As** to select a different format in the same Office family.
- **DOC and PPT** use a separate LibreOffice installation in /Applications or ~/Applications. Stillroom passes a copy to a private, headless conversion process and checks the resulting file type. On Catalina select an archived Intel LibreOffice build that supports 10.15. Current LibreOffice releases may require a newer macOS. See its published requirements. [LibreOffice system requirements](https://www.libreoffice.org/get-help/system-requirements/) · [LibreOffice release archive](https://downloadarchive.documentfoundation.org/libreoffice/old/)
- **Reader** opens PDF, DOC, DOCX, PPT, PPTX, TXT, RTF, PNG and JPEG. Choose **Open in editor** on a Word or PowerPoint file to open an editable workspace. Reader display is an approximation of the supported Office content. Word page navigation uses explicit page breaks. Native PDF search depends on a text layer.
- The **tab strip** keeps multiple files and drafts open. Autosave checks modified tabs every minute. Named files are updated after the compatibility review, recovery copies are stored for unnamed or blocked files, and a changed original is kept intact. If a file was altered outside Stillroom, use **Save As** to keep a copy. Older Stillroom files can be dropped into the window and migrated as Office drafts.
- In a presentation, drag a shape or picture onto the area outside the slide. It stays visible and editable there, and it stays outside the bounds during playback. Open **Transitions** for Push, Wipe, Cover, Uncover, Split, Zoom, Checkerboard, Fade and Smart Animate. Background areas and off-slide objects are clipped for playback, slide thumbnails and PDF export.
- Choose the **Flat**, **Paper and Wood** or **Blueprint** interface in Settings. The appearance applies to the editor and leaves printed and saved content intact. **Workspace and Toolbars** sets Top, Left or Right independently. Document zoom supports trackpad magnification, a slider, 100%, Fit Width and Fit Page.

## Office fidelity

Stillroom saves genuine Office files with editable supported content. Existing Office originals require a compatibility review before the first write. A document with a format warning or disk conflict can still have a local recovery copy. Advanced layout, charts, scripts, themes, embedded objects and effects outside the editable model can change. DOC/PPT conversion can introduce further differences. Preserve the original with **Save As** when its full fidelity matters.

Supported slide changes use standard PPTX transitions. Smart Animate has a Fade fallback for other editors. Stillroom retains its own Smart Animate parameters and object effects in additional PPTX metadata. Other editors can omit that metadata, and it may be lost in conversion to PPT. LibreOffice legacy conversions were exercised with representative real binary fixtures in Cloud. A Mac installation and the exact Catalina release of LibreOffice still need an end-to-end run.

## Review and future releases

Read [VERIFICATION.md](VERIFICATION.md) for tested workflows and hardware limits, [BUG-REPORT.md](BUG-REPORT.md) for the initial and final findings, and [GITHUB-UPDATES.md](GITHUB-UPDATES.md) for Sparkle build and release instructions.
