# Stillroom upgrade bug report

## Baseline before implementation

| ID | Severity | Area | Evidence and reproduction | Expected | Proposed fix |
|---|---|---|---|---|---|
| SR-01 | Critical | Save conflicts | Existing write bridge uses atomic replace without an expected revision. Open a file, change it externally, and save over it. Confirmed in implementation. | Detect newer disk content and keep both versions. | Guard in-place writes with a content fingerprint and retain recovery when saving fails. |
| SR-02 | High | File formats | Open DOCX or PPTX and invoke Save. It selects .stillroom. DOC and PPT are absent from the picker and decoder. Confirmed in implementation. | Save the same Office format and use explicit Save As for conversion. | Select DOCX/PPTX for new files and use a real legacy converter for DOC/PPT. |
| SR-03 | High | Draft isolation | Create a second document while the first is modified. The existing route requires replacing it, with one recovery record for the entire workspace. Confirmed in implementation. | Documents stay open independently and recover without colliding. | Add per-document sessions, revision state, and recovery records. |
| SR-04 | Medium | Slide canvas | Drag a shape across the edge of a slide. CSS hides the object outside the slide on the editor canvas. Confirmed in CSS. | Show and edit off-slide objects in the editor, clip during playback and output. | Add a scrollable pasteboard to the editor only. |
| SR-05 | Medium | Formatting | Toggle bold and place the cursor in unformatted text. Toolbar controls have no selection-derived state. Confirmed in implementation. | Bold, italic and underline reflect the selection. | Read queryCommandState and calculate mixed states across selected text runs. |
| SR-06 | Medium | Workspace | Docking is unavailable and formatting occupies a separate slide sidebar. Confirmed in implementation. | The same controls dock and adapt coherently. | Reflow a shared command area, with contextual presentation formatting. |
| SR-07 | Medium | Reader | Select a non-PDF Reader input. The app only supplies the native PDF view. Confirmed in implementation. | Open supported files read-only, with navigation and editor handoff. | Add format-aware read-only rendering and reuse PDFKit. |
| SR-08 | Low | Appearance | Open settings or Home. Gradients and small settings surface are the prior design. Confirmed in CSS. | Flat controls and flexible full-window settings. | Apply three shared appearance presets and fill remaining window space. |

## Independent findings before remediation

| ID | Severity | Area | Reproduction and actual behaviour | Expected | Proposed fix |
|---|---|---|---|---|---|
| SR-09 | Critical | Unsupported Office content | Open an existing DOCX containing a floating image or an internal bookmark link, edit, and let autosave run. OpenXML projection can omit details without a warning. Confirmed by reviewer in office.js and workspace.js. | A source file is only replaced after the user has reviewed compatibility. | Gate first overwrite of every imported Office file, persist the gate in recovery, and warn for known mismatches. |
| SR-10 | High | Older recovery copies | Place a pre-update Recovery.json in the Application Support folder and launch 0.3. The new folder scan bypasses the old record. Confirmed in native ready handler. | Allow the old draft to recover into a separate Office tab. | Read the old draft and retire its record after a new recovery copy is written. |
| SR-11 | High | Rapid PDF switching | Start two PDF opens or switch tabs during preparation. One shared pending slot can activate the other PDF and misapply page state. Confirmed by reviewer in bridge code. | A preview response and page event affect only its own file. | Use one keyed cache and validate the selected session after awaiting preparation. |
| SR-12 | Medium | Slide keyboard history | Add two text boxes and press Ctrl+Z once in Chromium. Two document-level handlers undo both. Reproduced independently. | Undo only the most recent command. | Put shortcut handling in one listener. |
| SR-13 | Medium | Reader pagination | Open a DOCX with a hard break inside a paragraph. Reader checks only top-level breaks and displays one page. Confirmed in reader.js. | Offer navigation at explicit page breaks. | Split page fragments at nested hard breaks. |
| SR-14 | Medium | Document font size | Set a point size with an insertion caret and start typing. The editor’s short timer exits before the eventual browser font tag exists. Confirmed by reading document.js. | The next typed characters inherit the requested size. | Apply pending point size when the browser creates the font run. |

| SR-15 | High | Closing a file | Reviewer delayed recovery cleanup by 850 ms, closed a clean document, then typed during cleanup. The tab disappeared with the new edit. | Keep edits written during a close request. | Compare revisions after cleanup and write recovery if the workspace changed. |
| SR-16 | Medium | Find/replace and slide coordinates | Unicode case-folding could alter text offsets; live drag could exceed the coordinate limit applied on reopen. Confirmed by review. | Use actual match offsets and the same slide bounds everywhere. | Use RegExp offsets and clamp the editor values. |

| SR-17 | High | Compatibility approval | Reviewer found that editing effects during an in-flight legacy save could accidentally approve effects outside that save's captured revision. | Approval describes the bytes being written. | Derive approval from the frozen model and recheck if its warnings changed after the destination picker. |

## Remediation and verification

| ID | Final status | Verification result |
|---|---|---|
| SR-01 | Fixed in code; native verification pending | Mocked external replacement and storage failure kept disk bytes unchanged and persisted recovery. The native writer coordinates writes and compares SHA-256 before atomic replacement. |
| SR-02 | Fixed and verified in Cloud; Mac converter invocation pending | Independent parsers reopened editable DOCX/PPTX. LibreOffice converted and reopened real binary DOC/PPT and exercised Save As. |
| SR-03 | Fixed and verified in browser | Separate two-draft recovery at the real one-minute tick and background-tab save workflow both passed. |
| SR-04 | Fixed and independently verified | Off-slide item remained selectable, retained negative distance after PPTX round trip and was clipped in playback. |
| SR-05 | Fixed and verified in browser | Bold, mixed formatting and keyboard undo/redo exercised. Mac native key dispatch still needs hardware. |
| SR-06 | Fixed and verified in browser | Top, left and right dock positions exercised, including a smaller window and larger settings text. |
| SR-07 | Fixed, with native checks pending | Office, text and image Reader paths exercised. Native PDFKit and RTF rendering require a Mac. |
| SR-08 | Fixed and visually verified | Running application screenshots show all three appearances, aligned template tiles and full-window settings. |
| SR-09 | Fixed and independently verified | Imported files wait for compatibility approval before overwriting. Cancel and cancelled Save As produced zero writes. Known internal-link, floating-picture and custom ratio limitations are reported. |
| SR-10 | Fixed and independently verified with mock bridge | A legacy recovery record was migrated to a new per-file copy before its older record was cleared. |
| SR-11 | Fixed in code; native verification pending | PDF keys are used for caching, activation, actions and page events. PDFKit behaviour could not be run in this environment. |
| SR-12 | Fixed and independently verified | Reproduction now undoes or redoes a single slide edit per keypress. |
| SR-13 | Fixed and independently verified | Reader showed three pages from two nested Word breaks and retained middle-page formatting. |
| SR-14 | Fixed and independently verified | An 18 pt insertion remained 18 pt after typing and a DOCX round trip. |
| SR-15 | Fixed and independently verified with mock bridge | Delayed cleanup during a tab close kept late text and wrote recovery. The native close sheet still needs a Mac run. |
| SR-16 | Fixed in code; targeted coverage limited | Find uses source offsets for case-insensitive matches. Live object positions use the same bounds as reopen. |
| SR-17 | Fixed and independently verified with mock bridge | An effect added during a delayed PPT save stayed dirty and its new compatibility warning still required review. |

### Remaining verification and known limits

- Run the installer on a 2017 MacBook Air with Catalina, exercise native close and save dialogs, PDFKit, VoiceOver, trackpad zoom, legacy LibreOffice conversion, wake-from-sleep autosave and formatting menu shortcuts. These remain unverified on target hardware.
- The Office editor has a bounded editable model. Advanced native Office features still require their original editor for full fidelity. Legacy conversion is an external dependency. Declarations and Linux package checks do not prove native performance or Mac launch success.
- The independent reviewer worked read-only. It reproduced data-safety and editing issues, then specifically rechecked compatibility approvals, recovery migration, undo, font sizing, Reader page breaks and the close race after fixes.
