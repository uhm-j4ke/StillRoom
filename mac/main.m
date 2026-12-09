#import <AppKit/AppKit.h>
#import <CommonCrypto/CommonDigest.h>
#if defined(STILLROOM_ENABLE_SPARKLE)
// These Swift annotations are absent from older macOS SDK headers.
#ifndef NS_SWIFT_SENDABLE
#define NS_SWIFT_SENDABLE
#endif
#ifndef NS_SWIFT_UI_ACTOR
#define NS_SWIFT_UI_ACTOR
#endif
#ifndef NS_SWIFT_ASYNC
#define NS_SWIFT_ASYNC(...)
#endif
#import <Sparkle/Sparkle.h>
#endif
#import <PDFKit/PDFKit.h>
#import <WebKit/WebKit.h>
#import <QuartzCore/QuartzCore.h>

static NSString *const AppName = @"Stillroom";
static NSString *const FileLimit = @"This file exceeds the 125 MB import limit.";

static NSString *HTMLText(NSString *source) {
    return [[[[source ?: @"" stringByReplacingOccurrencesOfString:@"&" withString:@"&amp;"]
        stringByReplacingOccurrencesOfString:@"<" withString:@"&lt;"] stringByReplacingOccurrencesOfString:@">" withString:@"&gt;"]
        stringByReplacingOccurrencesOfString:@"\"" withString:@"&quot;"];
}

static BOOL SafeExternalURL(NSURL *url) {
    NSString *scheme = url.scheme.lowercaseString;
    return [@[@"https", @"http", @"mailto"] containsObject:scheme];
}

static NSString *Fingerprint(NSData *bytes) {
    if (!bytes) return nil;
    unsigned char hash[CC_SHA256_DIGEST_LENGTH];
    CC_SHA256(bytes.bytes, (CC_LONG)bytes.length, hash);
    NSMutableString *hex = [NSMutableString stringWithCapacity:CC_SHA256_DIGEST_LENGTH * 2];
    for (NSUInteger i = 0; i < CC_SHA256_DIGEST_LENGTH; ++i) [hex appendFormat:@"%02x", hash[i]];
    return hex;
}

static BOOL MatchesOfficeFormat(NSData *data, NSString *format) {
    if (data.length < 8) return NO;
    const unsigned char *bytes = data.bytes;
    if ([format isEqualToString:@"docx"] || [format isEqualToString:@"pptx"])
        return bytes[0] == 'P' && bytes[1] == 'K' && bytes[2] == 3 && bytes[3] == 4;
    if ([format isEqualToString:@"doc"] || [format isEqualToString:@"ppt"]) {
        const unsigned char signature[] = {0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1};
        return memcmp(signature, bytes, sizeof(signature)) == 0;
    }
    return NO;
}

@interface PrintTextView : NSTextView
@property(copy) NSString *headerText;
@property(copy) NSString *footerText;
@property BOOL showNumbers;
@end

@implementation PrintTextView
- (NSAttributedString *)pageHeader {
    return [[NSAttributedString alloc] initWithString:_headerText ?: @""
        attributes:@{NSFontAttributeName:[NSFont systemFontOfSize:9], NSForegroundColorAttributeName:NSColor.grayColor}];
}
- (NSAttributedString *)pageFooter {
    NSString *suffix = self.showNumbers ? [NSString stringWithFormat:@"   %ld", (long)NSPrintOperation.currentOperation.currentPage] : @"";
    return [[NSAttributedString alloc] initWithString:[(_footerText ?: @"") stringByAppendingString:suffix]
        attributes:@{NSFontAttributeName:[NSFont systemFontOfSize:9], NSForegroundColorAttributeName:NSColor.grayColor}];
}
@end

@interface StillroomController : NSObject <NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate, PDFViewDelegate
#if defined(STILLROOM_ENABLE_SPARKLE)
, SPUUpdaterDelegate
#endif
>
@property NSWindow *window;
@property NSView *container;
@property WKWebView *web;
@property NSView *pdfHost;
@property PDFView *pdfView;
@property PDFThumbnailView *thumbs;
@property NSMutableDictionary<NSString *, PDFDocument *> *readerPDFs;
@property(copy) NSString *visiblePDFKey;
@property NSMutableDictionary<NSString *, PDFDocument *> *slideJobs;
@property NSMutableDictionary<NSString *, NSValue *> *jobSizes;
@property NSMutableArray<NSString *> *incoming;
@property dispatch_queue_t fileQueue;
@property NSURL *recoveryURL;
@property NSURL *recoveryDirectory;
@property dispatch_queue_t conversionQueue;
@property BOOL zoomEnabled;
@property id gestureMonitor;
@property NSURL *lastFolder;
@property BOOL ready;
@property BOOL allowClose;
@property BOOL pendingTermination;
@property BOOL closePromptOpen;
@property BOOL closeSaving;
@property BOOL showThumbs;
@property(copy) NSString *pdfQuery;
@property(copy) NSArray<PDFSelection *> *pdfMatches;
@property NSUInteger pdfMatchIndex;
#if defined(STILLROOM_ENABLE_SPARKLE)
@property SPUStandardUpdaterController *updateController;
@property(copy) NSString *pendingUpdateBuild;
#endif
@end

@implementation StillroomController

- (void)applicationDidFinishLaunching:(NSNotification *)notification {
    (void)notification;
    self.incoming = self.incoming ?: [NSMutableArray array];
    self.slideJobs = [NSMutableDictionary dictionary];
    self.readerPDFs = [NSMutableDictionary dictionary];
    self.jobSizes = [NSMutableDictionary dictionary];
    self.conversionQueue = dispatch_queue_create("com.stillroom.office.conversion", DISPATCH_QUEUE_SERIAL);
    self.fileQueue = dispatch_queue_create("com.stillroom.office.files", DISPATCH_QUEUE_SERIAL);
    NSURL *support = [NSFileManager.defaultManager URLsForDirectory:NSApplicationSupportDirectory inDomains:NSUserDomainMask].firstObject;
    self.recoveryURL = [[support URLByAppendingPathComponent:@"Stillroom" isDirectory:YES] URLByAppendingPathComponent:@"Recovery.json"];
    self.recoveryDirectory = [[self.recoveryURL URLByDeletingLastPathComponent] URLByAppendingPathComponent:@"Recovery" isDirectory:YES];
#if defined(STILLROOM_ENABLE_SPARKLE)
    self.updateController = [[SPUStandardUpdaterController alloc] initWithStartingUpdater:NO updaterDelegate:self userDriverDelegate:nil];
#endif
    [self buildMenus];
    [self buildWindow];
#if defined(STILLROOM_ENABLE_SPARKLE)
    [self.updateController startUpdater];
#endif
    [NSApp activateIgnoringOtherApps:YES];
}

- (void)buildWindow {
    self.window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, 1200, 790)
        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskMiniaturizable | NSWindowStyleMaskResizable
        backing:NSBackingStoreBuffered defer:NO];
    self.window.title = AppName;
    self.window.minSize = NSMakeSize(570, 420);
    self.window.collectionBehavior = NSWindowCollectionBehaviorFullScreenPrimary;
    self.window.releasedWhenClosed = NO;
    self.window.delegate = self;
    self.container = [[NSView alloc] initWithFrame:self.window.contentView.bounds];
    self.window.contentView = self.container;

    WKWebViewConfiguration *config = [[WKWebViewConfiguration alloc] init];
    [config.userContentController addScriptMessageHandler:self name:@"stillroom"];
    self.web = [[WKWebView alloc] initWithFrame:self.container.bounds configuration:config];
    self.web.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    self.web.navigationDelegate = self;
    [self.container addSubview:self.web];
    __weak typeof(self) weakSelf = self;
    self.gestureMonitor = [NSEvent addLocalMonitorForEventsMatchingMask:NSEventMaskMagnify handler:^NSEvent *(NSEvent *event) {
        StillroomController *controller = weakSelf;
        if (!controller.zoomEnabled || event.window != controller.window) return event;
        NSPoint point = [controller.web convertPoint:event.locationInWindow fromView:nil];
        CGFloat y = controller.web.isFlipped ? point.y : NSHeight(controller.web.bounds) - point.y;
        if (!NSPointInRect(point, controller.web.bounds)) return event;
        [controller sendFunction:@"nativeMagnify" arguments:@[@(event.magnification), @(point.x), @(y)]];
        return nil;
    }];
    [NSWorkspace.sharedWorkspace.notificationCenter addObserver:self selector:@selector(onWake:) name:NSWorkspaceDidWakeNotification object:nil];

    self.pdfHost = [[NSView alloc] initWithFrame:NSZeroRect];
    self.pdfHost.wantsLayer = YES;
    self.pdfHost.hidden = YES;
    [self.container addSubview:self.pdfHost];
    self.pdfView = [[PDFView alloc] initWithFrame:NSZeroRect];
    self.pdfView.delegate = self;
    self.pdfView.displayMode = kPDFDisplaySinglePageContinuous;
    self.pdfView.autoScales = YES;
    self.pdfView.minScaleFactor = .12;
    self.pdfView.maxScaleFactor = 5;
    self.pdfView.backgroundColor = [NSColor colorWithCalibratedRed:.91 green:.92 blue:.96 alpha:1];
    [self.pdfHost addSubview:self.pdfView];
    self.thumbs = [[PDFThumbnailView alloc] initWithFrame:NSZeroRect];
    self.thumbs.PDFView = self.pdfView;
    self.thumbs.thumbnailSize = NSMakeSize(96, 128);
    self.thumbs.backgroundColor = NSColor.windowBackgroundColor;
    [self.pdfHost addSubview:self.thumbs];
    [NSNotificationCenter.defaultCenter addObserver:self selector:@selector(pageChanged:)
        name:PDFViewPageChangedNotification object:self.pdfView];

    NSURL *appDirectory = [NSBundle.mainBundle.resourceURL URLByAppendingPathComponent:@"app" isDirectory:YES];
    [self.web loadFileURL:[appDirectory URLByAppendingPathComponent:@"index.html"] allowingReadAccessToURL:appDirectory];
    [self.window center];
    [self.window makeKeyAndOrderFront:nil];
}

- (NSMenuItem *)item:(NSString *)title action:(SEL)action key:(NSString *)key {
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:title action:action keyEquivalent:key ?: @""];
    return item;
}

- (void)addTo:(NSMenu *)menu title:(NSString *)title command:(NSString *)command key:(NSString *)key {
    NSMenuItem *item = [self item:title action:@selector(runMenu:) key:key];
    item.target = self;
    item.representedObject = command;
    [menu addItem:item];
}

- (NSMenu *)submenu:(NSString *)title in:(NSMenu *)root {
    NSMenuItem *item = [[NSMenuItem alloc] initWithTitle:title action:nil keyEquivalent:@""];
    NSMenu *menu = [[NSMenu alloc] initWithTitle:title];
    item.submenu = menu;
    [root addItem:item];
    return menu;
}

- (void)onWake:(NSNotification *)note {
    (void)note;
    [self sendFunction:@"nativeWake" arguments:@[]];
}

#if defined(STILLROOM_ENABLE_SPARKLE)
- (BOOL)updatesAllowed:(NSError * __autoreleasing *)error {
    if (self.ready && !self.window.isDocumentEdited && !self.closeSaving && !self.window.attachedSheet) return YES;
    if (error) *error = [NSError errorWithDomain:@"com.stillroom.office.update" code:1 userInfo:@{
        NSLocalizedDescriptionKey:@"Save your open work and close any file dialogue before checking for updates."
    }];
    return NO;
}

- (BOOL)updater:(SPUUpdater *)updater mayPerformUpdateCheck:(SPUUpdateCheck)updateCheck error:(NSError * __autoreleasing *)error {
    (void)updater;
    (void)updateCheck;
    return [self updatesAllowed:error];
}

- (BOOL)updater:(SPUUpdater *)updater shouldProceedWithUpdate:(SUAppcastItem *)item updateCheck:(SPUUpdateCheck)updateCheck error:(NSError * __autoreleasing *)error {
    (void)updater;
    (void)updateCheck;
    if (![self updatesAllowed:error]) return NO;
    NSURL *url = item.fileURL;
    BOOL githubDownload = [url.host.lowercaseString isEqualToString:@"github.com"] &&
        [url.path hasPrefix:@"/uhm-j4ke/StillRoom/releases/download/"];
    BOOL allowed = [url.scheme.lowercaseString isEqualToString:@"https"] &&
        [url.pathExtension.lowercaseString isEqualToString:@"zip"] && githubDownload &&
        !item.isDeltaUpdate && [item.installationType isEqualToString:@"application"];
    if (!allowed && error) *error = [NSError errorWithDomain:@"com.stillroom.office.update" code:2 userInfo:@{
        NSLocalizedDescriptionKey:@"This release does not supply a valid Stillroom application update."
    }];
    return allowed;
}

- (void)updater:(SPUUpdater *)updater willInstallUpdate:(SUAppcastItem *)item {
    (void)updater;
    self.pendingUpdateBuild = item.versionString;
    NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
    NSDictionary *openFiles = [defaults dictionaryForKey:@"StillroomOpenFiles"];
    if (openFiles && self.pendingUpdateBuild) {
        [defaults setObject:@{@"build":self.pendingUpdateBuild,@"state":openFiles} forKey:@"StillroomRestoreAfterUpdate"];
    }
}

- (void)updater:(SPUUpdater *)updater didAbortWithError:(NSError *)error {
    (void)updater;
    (void)error;
    if (!self.pendingUpdateBuild) return;
    self.pendingUpdateBuild = nil;
    [NSUserDefaults.standardUserDefaults removeObjectForKey:@"StillroomRestoreAfterUpdate"];
}
#endif

- (void)buildMenus {
    NSMenu *main = [[NSMenu alloc] initWithTitle:@"Main"];
    NSMenu *app = [self submenu:AppName in:main];
    [app addItem:[self item:@"About Stillroom" action:@selector(orderFrontStandardAboutPanel:) key:@""]];
#if defined(STILLROOM_ENABLE_SPARKLE)
    NSMenuItem *update = [self item:@"Check for Updates…" action:@selector(checkForUpdates:) key:@""];
    update.target = self.updateController;
    [app addItem:update];
#endif
    [self addTo:app title:@"Settings…" command:@"settings" key:@""];
    [app addItem:NSMenuItem.separatorItem];
    [app addItem:[self item:@"Hide Stillroom" action:@selector(hide:) key:@"h"]];
    [app addItem:[self item:@"Quit Stillroom" action:@selector(terminate:) key:@"q"]];

    NSMenu *file = [self submenu:@"File" in:main];
    [self addTo:file title:@"New Document" command:@"newDoc" key:@"n"];
    [self addTo:file title:@"New Presentation" command:@"newDeck" key:@"N"];
    [self addTo:file title:@"Open…" command:@"open" key:@""];
    [self addTo:file title:@"Open in Reader…" command:@"openReader" key:@""];
    [file addItem:NSMenuItem.separatorItem];
    [self addTo:file title:@"Save" command:@"save" key:@""];
    [self addTo:file title:@"Save As…" command:@"saveAs" key:@"S"];
    [self addTo:file title:@"Duplicate" command:@"duplicate" key:@""];
    [self addTo:file title:@"Save a Backup…" command:@"backup" key:@""];
    [file addItem:NSMenuItem.separatorItem];
    [self addTo:file title:@"Export to Office…" command:@"exportOffice" key:@""];
    [self addTo:file title:@"Export as PDF…" command:@"exportPDF" key:@""];
    [self addTo:file title:@"Print…" command:@"print" key:@"p"];
    [self addTo:file title:@"Close Tab" command:@"closeCurrent" key:@"w"];
    [file addItem:[self item:@"Close Window" action:@selector(performClose:) key:@"W"]];

    NSMenu *edit = [self submenu:@"Edit" in:main];
    [self addTo:edit title:@"Undo" command:@"editUndo" key:@"z"];
    [self addTo:edit title:@"Redo" command:@"editRedo" key:@"Z"];
    [edit addItem:NSMenuItem.separatorItem];
    [edit addItem:[self item:@"Cut" action:@selector(cut:) key:@"x"]];
    [edit addItem:[self item:@"Copy" action:@selector(copy:) key:@"c"]];
    [edit addItem:[self item:@"Paste" action:@selector(paste:) key:@"v"]];
    [self addTo:edit title:@"Paste Without Formatting" command:@"plainPaste" key:@""];
    [edit addItem:[self item:@"Select All" action:@selector(selectAll:) key:@"a"]];
    [self addTo:edit title:@"Find…" command:@"find" key:@"f"];

    NSMenu *format = [self submenu:@"Format" in:main];
    [self addTo:format title:@"Bold" command:@"formatBold" key:@"b"];
    [self addTo:format title:@"Italic" command:@"formatItalic" key:@"i"];
    [self addTo:format title:@"Underline" command:@"formatUnderline" key:@"u"];
    [self addTo:format title:@"Insert or Edit Link…" command:@"docLink" key:@"k"];
    [self addTo:format title:@"Paragraph…" command:@"paragraph" key:@""];
    [self addTo:format title:@"Page Setup…" command:@"docLayout" key:@""];

    NSMenu *view = [self submenu:@"View" in:main];
    [self addTo:view title:@"Home" command:@"home" key:@""];
    [self addTo:view title:@"Focus Mode" command:@"focus" key:@""];
    [self addTo:view title:@"Present" command:@"present" key:@""];
    NSMenu *window = [self submenu:@"Window" in:main];
    [window addItem:[self item:@"Minimize" action:@selector(performMiniaturize:) key:@"m"]];
    NSApp.windowsMenu = window;
    NSApp.mainMenu = main;
}

- (BOOL)validateMenuItem:(NSMenuItem *)item {
    if (item.action != @selector(runMenu:)) return YES;
    return self.ready;
}

- (void)sendFunction:(NSString *)name arguments:(NSArray *)arguments {
    NSMutableArray *encoded = [NSMutableArray array];
    for (id item in arguments) {
        NSData *json = [NSJSONSerialization dataWithJSONObject:item ?: NSNull.null options:NSJSONWritingFragmentsAllowed error:nil];
        NSString *value = [[NSString alloc] initWithData:json encoding:NSUTF8StringEncoding] ?: @"null";
        value = [[value stringByReplacingOccurrencesOfString:@"\u2028" withString:@"\\u2028"] stringByReplacingOccurrencesOfString:@"\u2029" withString:@"\\u2029"];
        [encoded addObject:value];
    }
    NSString *javascript = [NSString stringWithFormat:@"window.%@(%@)",name,[encoded componentsJoinedByString:@","]];
    [self.web evaluateJavaScript:javascript completionHandler:nil];
}

- (void)runMenu:(NSMenuItem *)sender {
    [self sendFunction:@"nativeCommand" arguments:@[sender.representedObject]];
}

- (BOOL)application:(NSApplication *)sender openFile:(NSString *)filename {
    (void)sender;
    if (self.ready) [self sendFunction:@"nativeOpenPath" arguments:@[filename]];
    else {
        if (!self.incoming) self.incoming = [NSMutableArray array];
        [self.incoming addObject:filename];
    }
    return YES;
}

- (BOOL)applicationShouldHandleReopen:(NSApplication *)sender hasVisibleWindows:(BOOL)visible {
    (void)sender;
    if (!visible) [self.window makeKeyAndOrderFront:nil];
    return YES;
}

- (void)finishClose {
    self.closePromptOpen = NO;
    self.closeSaving = NO;
    self.allowClose = YES;
    if (self.pendingTermination) {
        self.pendingTermination = NO;
        [NSApp replyToApplicationShouldTerminate:YES];
    } else {
        [self.window close];
        self.allowClose = NO;
    }
}

- (void)cancelClose {
    self.closePromptOpen = NO;
    self.closeSaving = NO;
    if (self.pendingTermination) {
        self.pendingTermination = NO;
        [NSApp replyToApplicationShouldTerminate:NO];
    }
}

- (void)requestEditedWindowClose {
    if (self.closePromptOpen || self.closeSaving) return;
    if (self.window.attachedSheet) {
        [self cancelClose];
        return;
    }
    self.closePromptOpen = YES;
    if (!self.window.isVisible) [self.window makeKeyAndOrderFront:nil];
    NSAlert *alert = [[NSAlert alloc] init];
    alert.messageText = @"Save open files before closing?";
    alert.informativeText = @"Choose Save to keep changes in all open files, or Discard Changes to close the workspace.";
    [alert addButtonWithTitle:@"Save"];
    [alert addButtonWithTitle:@"Cancel"];
    [alert addButtonWithTitle:@"Discard Changes"];
    alert.buttons[1].keyEquivalent = @"\033";
    [alert beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse response) {
        if (response == NSAlertFirstButtonReturn) {
            self.closePromptOpen = NO;
            self.closeSaving = YES;
            dispatch_async(dispatch_get_main_queue(), ^{
                [self.web evaluateJavaScript:@"void window.nativeCloseSave()" completionHandler:^(id result, NSError *error) {
                    (void)result;
                    if (error) [self cancelClose];
                }];
            });
        } else if (response == NSAlertThirdButtonReturn) {
            self.closePromptOpen = NO;
            self.closeSaving = YES;
            [self.web evaluateJavaScript:@"void window.nativeCloseDiscard()" completionHandler:^(id result, NSError *error) {
                (void)result;
                if (error) [self cancelClose];
            }];
        } else {
            [self cancelClose];
        }
    }];
}

- (BOOL)windowShouldClose:(NSWindow *)window {
    if (self.allowClose || !window.isDocumentEdited) return YES;
    [self requestEditedWindowClose];
    return NO;
}

- (NSApplicationTerminateReply)applicationShouldTerminate:(NSApplication *)sender {
    (void)sender;
    if (self.allowClose || !self.window.isDocumentEdited) return NSTerminateNow;
    self.pendingTermination = YES;
    dispatch_async(dispatch_get_main_queue(), ^{ [self requestEditedWindowClose]; });
    return NSTerminateLater;
}

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action decisionHandler:(void (^)(WKNavigationActionPolicy))reply {
    (void)webView;
    NSURL *url = action.request.URL;
    if (url.isFileURL && [url.path hasPrefix:NSBundle.mainBundle.resourceURL.path]) {
        reply(WKNavigationActionPolicyAllow);
        return;
    }
    reply(WKNavigationActionPolicyCancel);
}

- (void)result:(NSString *)identifier value:(id)value error:(NSString *)error {
    [self sendFunction:@"nativeResult" arguments:@[identifier ?: @"",value ?: NSNull.null,error ?: NSNull.null]];
}

- (void)positionPDF:(NSDictionary *)frame {
    CGFloat h = [frame[@"h"] doubleValue], w = [frame[@"w"] doubleValue];
    CGFloat x = [frame[@"x"] doubleValue], y = self.container.bounds.size.height - [frame[@"y"] doubleValue] - h;
    self.pdfHost.frame = NSMakeRect(x,y,MAX(0,w),MAX(0,h));
    [self layoutPDF];
}

- (void)layoutPDF {
    NSRect frame = self.pdfHost.bounds;
    CGFloat thumbWidth = self.showThumbs ? MIN(138, NSWidth(frame)*.30) : 0;
    self.thumbs.hidden = !self.showThumbs;
    self.thumbs.frame = NSMakeRect(0,0,thumbWidth,NSHeight(frame));
    self.pdfView.frame = NSMakeRect(thumbWidth,0,MAX(0,NSWidth(frame)-thumbWidth),NSHeight(frame));
}

- (NSUInteger)pageIndex {
    PDFPage *page = self.pdfView.currentPage;
    NSUInteger index = page ? [self.pdfView.document indexForPage:page] : 0;
    return index == NSNotFound ? 1 : index+1;
}

- (void)pageChanged:(NSNotification *)notification {
    (void)notification;
    if (!self.pdfHost.hidden && self.visiblePDFKey) [self sendFunction:@"pdfPageChanged" arguments:@[self.visiblePDFKey,@([self pageIndex])]];
}

- (void)PDFViewWillClickOnLink:(PDFView *)sender withURL:(NSURL *)url {
    (void)sender;
    if (SafeExternalURL(url)) [NSWorkspace.sharedWorkspace openURL:url];
}

- (NSURL *)folder:(NSString *)name {
    if ([name isEqualToString:@"Last folder"] && self.lastFolder) return self.lastFolder;
    NSSearchPathDirectory directory = NSDocumentDirectory;
    if ([name isEqualToString:@"Desktop"]) directory = NSDesktopDirectory;
    if ([name isEqualToString:@"Downloads"]) directory = NSDownloadsDirectory;
    return [NSFileManager.defaultManager URLsForDirectory:directory inDomains:NSUserDomainMask].firstObject;
}

- (void)readURL:(NSURL *)url reply:(NSString *)identifier {
    dispatch_async(self.fileQueue, ^{
        NSError *error = nil;
        NSDictionary *attributes = [NSFileManager.defaultManager attributesOfItemAtPath:url.path error:&error];
        NSData *bytes = nil;
        NSString *message = error.localizedDescription;
        if (!error && [attributes[NSFileSize] unsignedLongLongValue] > 125ULL * 1024 * 1024) message = FileLimit;
        if (!message) bytes = [NSData dataWithContentsOfURL:url options:0 error:&error];
        NSString *path = url.URLByResolvingSymlinksInPath.path;
        NSDictionary *payload = bytes ? @{@"bytes":[bytes base64EncodedStringWithOptions:0],@"name":url.lastPathComponent,@"path":path,@"fingerprint":Fingerprint(bytes)} : nil;
        dispatch_async(dispatch_get_main_queue(), ^{
            if (payload) self.lastFolder = [url URLByDeletingLastPathComponent];
            [self result:identifier value:payload error:message ?: error.localizedDescription];
        });
    });
}

- (void)choose:(NSString *)method data:(NSDictionary *)data reply:(NSString *)identifier {
    NSString *path = data[@"path"];
    if (path.length) {
        [self readURL:[NSURL fileURLWithPath:path] reply:identifier];
        return;
    }
    NSOpenPanel *panel = [NSOpenPanel openPanel];
    panel.canChooseDirectories = NO;
    panel.allowsMultipleSelection = NO;
    panel.directoryURL = [self folder:data[@"location"]];
    panel.allowedFileTypes = [method isEqualToString:@"image"] ? @[@"png",@"jpg",@"jpeg",@"gif",@"webp"] :
        [method isEqualToString:@"preset"] ? @[@"json"] :
        [method isEqualToString:@"openReader"] ? @[@"pdf",@"doc",@"docx",@"ppt",@"pptx",@"txt",@"rtf",@"png",@"jpg",@"jpeg"] : @[@"doc",@"docx",@"ppt",@"pptx"];
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
        if (result == NSModalResponseOK && panel.URL) [self readURL:panel.URL reply:identifier];
        else [self result:identifier value:nil error:nil];
    }];
}

- (void)writeBytes:(NSData *)bytes to:(NSURL *)destination reply:(NSString *)identifier {
    if (!bytes) {
        [self result:identifier value:nil error:@"Stillroom could not encode this file."];
        return;
    }
    dispatch_async(self.fileQueue, ^{
        NSError *error = nil;
        BOOL ok = [bytes writeToURL:destination options:NSDataWritingAtomic error:&error];
        dispatch_async(dispatch_get_main_queue(), ^{
            if (ok) self.lastFolder = [destination URLByDeletingLastPathComponent];
            [self result:identifier value:ok ? destination.path : nil error:ok ? nil : error.localizedDescription ?: @"The file could not be saved."];
        });
    });
}

- (void)destination:(NSDictionary *)data extension:(NSString *)extension completion:(void (^)(NSURL *))done {
    NSString *path = data[@"path"];
    if (path.length) {
        done([NSURL fileURLWithPath:path]);
        return;
    }
    NSSavePanel *panel = [NSSavePanel savePanel];
    panel.allowedFileTypes = @[extension];
    panel.canCreateDirectories = YES;
    panel.nameFieldStringValue = data[@"name"] ?: @"Untitled";
    panel.directoryURL = [self folder:data[@"location"]];
    [panel beginSheetModalForWindow:self.window completionHandler:^(NSModalResponse result) {
        done(result == NSModalResponseOK ? panel.URL : nil);
    }];
}

- (void)printOperation:(NSPrintOperation *)operation export:(BOOL)exportPDF data:(NSDictionary *)data reply:(NSString *)identifier {
    if (!operation) {
        [self result:identifier value:nil error:@"The print operation could not be prepared."];
        return;
    }
    if (!exportPDF) {
        BOOL printed = [operation runOperation];
        [self result:identifier value:@(printed) error:nil];
        return;
    }
    [self destination:data extension:@"pdf" completion:^(NSURL *url) {
        if (!url) {
            [self result:identifier value:nil error:nil];
            return;
        }
        NSString *filename = [NSString stringWithFormat:@"Stillroom-%@.pdf",NSUUID.UUID.UUIDString];
        NSURL *temporary = [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:filename]];
        operation.showsPrintPanel = NO;
        operation.showsProgressPanel = NO;
        operation.printInfo.jobDisposition = NSPrintSaveJob;
        operation.printInfo.dictionary[NSPrintJobSavingURL] = temporary;
        BOOL rendered = [operation runOperation];
        NSData *content = rendered ? [NSData dataWithContentsOfURL:temporary] : nil;
        [NSFileManager.defaultManager removeItemAtURL:temporary error:nil];
        if (content) [self writeBytes:content to:url reply:identifier];
        else [self result:identifier value:nil error:@"The print system could not create the PDF."];
    }];
}

- (void)printDocument:(NSDictionary *)data reply:(NSString *)identifier {
    NSArray *size = data[@"paper"];
    CGFloat width = [size[0] doubleValue], height = [size[1] doubleValue], margin = [data[@"margin"] doubleValue];
    NSPrintInfo *info = [NSPrintInfo.sharedPrintInfo copy];
    info.paperSize = NSMakeSize(width,height);
    info.topMargin = margin;
    info.bottomMargin = margin;
    info.leftMargin = margin;
    info.rightMargin = margin;
    info.horizontalPagination = NSPrintingPaginationModeFit;
    info.verticalPagination = NSPrintingPaginationModeAutomatic;
    info.horizontallyCentered = NO;
    info.verticallyCentered = NO;

    NSString *markup = [NSString stringWithFormat:@"<html><head><meta charset='utf-8'><style>body{font-family:\"%@\";font-size:%@pt}table{border-collapse:collapse}td,th{border:1px solid #babed2;padding:4px}img{max-width:100%%}p{margin-bottom:6pt}</style></head><body>%@</body></html>",
        HTMLText(data[@"font"]),data[@"size"],data[@"html"] ?: @""];
    NSData *bytes = [markup dataUsingEncoding:NSUTF8StringEncoding];
    NSError *error = nil;
    NSAttributedString *content = [[NSAttributedString alloc] initWithData:bytes
        options:@{NSDocumentTypeDocumentAttribute:NSHTMLTextDocumentType,NSCharacterEncodingDocumentAttribute:@(NSUTF8StringEncoding)}
        documentAttributes:nil error:&error];
    if (!content) {
        [self result:identifier value:nil error:error.localizedDescription ?: @"This document could not be prepared for printing."];
        return;
    }
    CGFloat textWidth = MAX(72,width-2*margin);
    PrintTextView *text = [[PrintTextView alloc] initWithFrame:NSMakeRect(0,0,textWidth,100)];
    text.headerText = data[@"header"];
    text.footerText = data[@"footer"];
    text.showNumbers = [data[@"numbers"] boolValue];
    text.drawsBackground = NO;
    text.textContainerInset = NSZeroSize;
    text.textContainer.lineFragmentPadding = 0;
    text.textContainer.containerSize = NSMakeSize(textWidth,CGFLOAT_MAX);
    text.textContainer.widthTracksTextView = YES;
    text.verticallyResizable = YES;
    [text.textStorage setAttributedString:content];
    [text.layoutManager ensureLayoutForTextContainer:text.textContainer];
    CGFloat naturalHeight = NSHeight([text.layoutManager usedRectForTextContainer:text.textContainer]);
    [text setFrameSize:NSMakeSize(textWidth,MAX(24,ceil(naturalHeight)+18))];
    NSPrintOperation *operation = [NSPrintOperation printOperationWithView:text printInfo:info];
    [self printOperation:operation export:[data[@"exportPDF"] boolValue] data:data reply:identifier];
}

- (void)officeStat:(NSURL *)url reply:(NSString *)identifier {
    dispatch_async(self.fileQueue, ^{
        NSURL *target = url.URLByResolvingSymlinksInPath;
        NSFileManager *fm = NSFileManager.defaultManager;
        BOOL exists = [fm fileExistsAtPath:target.path];
        NSError *error = nil;
        NSData *contents = exists ? [NSData dataWithContentsOfURL:target options:0 error:&error] : nil;
        NSDictionary *result = !exists || contents ? @{@"path":target.path,@"fingerprint":Fingerprint(contents) ?: @""} : nil;
        dispatch_async(dispatch_get_main_queue(), ^{ [self result:identifier value:result error:error.localizedDescription]; });
    });
}

- (void)officeWrite:(NSDictionary *)data reply:(NSString *)identifier {
    dispatch_async(self.fileQueue, ^{
        NSString *path = data[@"path"], *format = data[@"format"], *expected = data[@"fingerprint"];
        NSData *bytes = [[NSData alloc] initWithBase64EncodedString:data[@"bytes"] ?: @"" options:0];
        NSURL *destination = path.length ? [NSURL fileURLWithPath:path].URLByResolvingSymlinksInPath : nil;
        NSString *errorMessage = nil;
        __block NSDictionary *result = nil;
        if (!destination || ![destination.path isEqualToString:path] || !expected || ![destination.pathExtension.lowercaseString isEqualToString:format] || !MatchesOfficeFormat(bytes,format)) {
            errorMessage = @"The destination or generated file format is invalid.";
        } else {
            NSError *coordinateError = nil;
            NSFileCoordinator *coordinator = [[NSFileCoordinator alloc] initWithFilePresenter:nil];
            __block NSString *writeError = nil;
            [coordinator coordinateWritingItemAtURL:destination options:NSFileCoordinatorWritingForReplacing error:&coordinateError byAccessor:^(NSURL *url) {
                NSFileManager *fm = NSFileManager.defaultManager;
                BOOL exists = [fm fileExistsAtPath:url.path];
                NSError *ioError = nil;
                NSData *previous = exists ? [NSData dataWithContentsOfURL:url options:0 error:&ioError] : nil;
                if (exists && !previous) writeError = ioError.localizedDescription ?: @"The existing file could not be read.";
                else if (![expected isEqualToString:Fingerprint(previous) ?: @""])
                    writeError = @"The file changed on disk or was removed. Your changes are still open. Use Save As to keep a separate copy.";
                else if (exists && ![fm isWritableFileAtPath:url.path])
                    writeError = @"The existing file is read-only. Use Save As to keep a separate copy.";
                else if ([bytes writeToURL:url options:NSDataWritingAtomic error:&ioError])
                    result = @{@"path":url.path, @"fingerprint":Fingerprint(bytes)};
                else writeError = ioError.localizedDescription ?: @"The file could not be saved.";
            }];
            errorMessage = writeError ?: coordinateError.localizedDescription;
        }
        dispatch_async(dispatch_get_main_queue(), ^{
            if (result) self.lastFolder = [destination URLByDeletingLastPathComponent];
            [self result:identifier value:result error:errorMessage];
        });
    });
}

- (void)convertOffice:(NSDictionary *)data reply:(NSString *)identifier {
    dispatch_async(self.conversionQueue, ^{
        NSDictionary *filters = @{@"doc":@"doc:MS Word 97",@"docx":@"docx:Office Open XML Text",
                                  @"ppt":@"ppt:MS PowerPoint 97",@"pptx":@"pptx:Impress MS PowerPoint 2007 XML"};
        NSString *from = data[@"from"], *to = data[@"to"];
        NSData *bytes = [[NSData alloc] initWithBase64EncodedString:data[@"bytes"] ?: @"" options:0];
        NSData *converted = nil;
        NSError *error = nil;
        NSString *reason = nil;
        NSFileManager *fm = NSFileManager.defaultManager;
        NSString *relative = @"Applications/LibreOffice.app/Contents/MacOS/soffice";
        NSString *app = [@"/" stringByAppendingPathComponent:relative];
        if (![fm isExecutableFileAtPath:app]) app = [NSHomeDirectory() stringByAppendingPathComponent:relative];
        NSURL *folder = [NSURL fileURLWithPath:[NSTemporaryDirectory() stringByAppendingPathComponent:[@"Stillroom-" stringByAppendingString:NSUUID.UUID.UUIDString]] isDirectory:YES];
        if (!filters[from] || !filters[to] || !MatchesOfficeFormat(bytes,from) ||
            !((([from hasPrefix:@"doc"] && [to hasPrefix:@"doc"]) || ([from hasPrefix:@"ppt"] && [to hasPrefix:@"ppt"])) && ![from isEqualToString:to]))
            reason = @"The selected Office file is damaged or its format is invalid.";
        else if (![fm isExecutableFileAtPath:app])
            reason = @"DOC and PPT conversion needs LibreOffice in Applications. On Catalina, use a LibreOffice release that supports macOS 10.15.";
        else if ([fm createDirectoryAtURL:folder withIntermediateDirectories:NO attributes:@{NSFilePosixPermissions:@0700} error:&error]) {
            NSURL *input = [folder URLByAppendingPathComponent:[@"Input." stringByAppendingString:from]];
            NSURL *out = [folder URLByAppendingPathComponent:[@"Input." stringByAppendingString:to]];
            NSURL *profile = [folder URLByAppendingPathComponent:@"Profile" isDirectory:YES];
            NSURL *profileUser = [profile URLByAppendingPathComponent:@"user" isDirectory:YES];
            NSString *registry = @"<?xml version=\"1.0\" encoding=\"UTF-8\"?>"
                "<oor:items xmlns:oor=\"http://openoffice.org/2001/registry\">"
                "<item oor:path=\"/org.openoffice.Office.Common/Security/Scripting\">"
                "<prop oor:name=\"DisableMacrosExecution\" oor:op=\"fuse\"><value>true</value></prop>"
                "<prop oor:name=\"DisableActiveContent\" oor:op=\"fuse\"><value>true</value></prop>"
                "<prop oor:name=\"BlockUntrustedRefererLinks\" oor:op=\"fuse\"><value>true</value></prop>"
                "</item></oor:items>";
            BOOL initialized = [fm createDirectoryAtURL:profileUser withIntermediateDirectories:YES attributes:@{NSFilePosixPermissions:@0700} error:&error] &&
                [registry writeToURL:[profileUser URLByAppendingPathComponent:@"registrymodifications.xcu"] atomically:YES encoding:NSUTF8StringEncoding error:&error];
            if (initialized && [bytes writeToURL:input options:NSDataWritingAtomic error:&error]) {
                NSTask *task = [[NSTask alloc] init];
                task.executableURL = [NSURL fileURLWithPath:app];
                task.arguments = @[[@"-env:UserInstallation=" stringByAppendingString:profile.absoluteString],
                                   @"--headless",@"--nologo",@"--nodefault",@"--norestore",@"--convert-to",filters[to],@"--outdir",folder.path,input.path];
                task.standardOutput = NSFileHandle.fileHandleWithNullDevice;
                task.standardError = NSFileHandle.fileHandleWithNullDevice;
                task.standardInput = NSFileHandle.fileHandleWithNullDevice;
                dispatch_semaphore_t done = dispatch_semaphore_create(0);
                task.terminationHandler = ^(NSTask *finished) {(void)finished;dispatch_semaphore_signal(done);};
                if ([task launchAndReturnError:&error]) {
                    if (dispatch_semaphore_wait(done,dispatch_time(DISPATCH_TIME_NOW,60*NSEC_PER_SEC)) == 0) {
                        NSDictionary *attributes = [fm attributesOfItemAtPath:out.path error:NULL];
                        if (task.terminationStatus == 0 && [attributes[NSFileSize] unsignedLongLongValue] <= 125ULL*1024*1024)
                            converted = [NSData dataWithContentsOfURL:out options:0 error:NULL];
                        if (!MatchesOfficeFormat(converted,to)) {
                            converted = nil;
                            reason = @"LibreOffice did not produce a valid file. It may be password-protected, damaged, or too large.";
                        }
                    } else {
                        [task terminate];
                        reason = @"Office conversion timed out. The original file is unchanged.";
                    }
                }
            }
            [fm removeItemAtURL:folder error:NULL];
        }
        NSString *message = reason ?: error.localizedDescription;
        NSDictionary *result = converted ? @{@"bytes":[converted base64EncodedStringWithOptions:0]} : nil;
        dispatch_async(dispatch_get_main_queue(), ^{ [self result:identifier value:result error:result ? nil : message ?: @"Office conversion failed."]; });
    });
}

- (void)recovery:(NSString *)method data:(NSDictionary *)data reply:(NSString *)identifier {
    dispatch_async(self.fileQueue, ^{
        NSFileManager *fm = NSFileManager.defaultManager;
        NSError *error = nil;
        id result = nil;
        if ([method isEqualToString:@"ready"]) {
            NSMutableArray *records = [NSMutableArray array];
            NSArray *files = [fm contentsOfDirectoryAtURL:self.recoveryDirectory includingPropertiesForKeys:nil options:NSDirectoryEnumerationSkipsHiddenFiles error:NULL];
            for (NSURL *url in files) if ([url.pathExtension isEqualToString:@"json"]) {
                NSString *record = [NSString stringWithContentsOfURL:url encoding:NSUTF8StringEncoding error:NULL];
                if (record) [records addObject:record];
            }
            NSString *legacy = [NSString stringWithContentsOfURL:self.recoveryURL encoding:NSUTF8StringEncoding error:NULL];
            NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
            NSDictionary *marker = [defaults dictionaryForKey:@"StillroomRestoreAfterUpdate"];
            NSString *currentBuild = [NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleVersion"];
            NSString *appVersion = [NSBundle.mainBundle objectForInfoDictionaryKey:@"CFBundleShortVersionString"];
            NSDictionary *tabs = [currentBuild isEqual:marker[@"build"]] ? marker[@"state"] : nil;
            NSMutableDictionary *state = [@{@"recoveries":records} mutableCopy];
            if (appVersion) state[@"appVersion"] = appVersion;
            if (legacy) state[@"recovery"] = legacy;
            if (tabs) state[@"reopenAfterUpdate"] = tabs;
            result = state;
        } else if ([method isEqualToString:@"legacyRecoveryClear"]) {
            if ([fm fileExistsAtPath:self.recoveryURL.path]) [fm removeItemAtURL:self.recoveryURL error:&error];
        } else {
            NSString *key = data[@"key"];
            BOOL valid = [key isKindOfClass:NSString.class] && key.length && key.length <= 100 &&
                [key rangeOfCharacterFromSet:[NSCharacterSet characterSetWithCharactersInString:@"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-_"].invertedSet].location == NSNotFound;
            if (!valid) {
                dispatch_async(dispatch_get_main_queue(), ^{ [self result:identifier value:nil error:@"The recovery key is invalid."]; });
                return;
            }
            NSURL *url = [self.recoveryDirectory URLByAppendingPathComponent:[key stringByAppendingString:@".json"]];
            if ([method isEqualToString:@"recoveryWrite"]) {
                BOOL ok = [fm createDirectoryAtURL:self.recoveryDirectory withIntermediateDirectories:YES attributes:@{NSFilePosixPermissions:@0700} error:&error];
                if (ok) [data[@"record"] writeToURL:url atomically:YES encoding:NSUTF8StringEncoding error:&error];
            } else if ([method isEqualToString:@"recoveryClear"] && [fm fileExistsAtPath:url.path]) {
                [fm removeItemAtURL:url error:&error];
            }
        }
        dispatch_async(dispatch_get_main_queue(), ^{ [self result:identifier value:result error:error.localizedDescription]; });
    });
}

- (void)preparePDF:(NSDictionary *)data reply:(NSString *)identifier {
    NSData *bytes = [[NSData alloc] initWithBase64EncodedString:data[@"bytes"] ?: @"" options:0];
    PDFDocument *document = bytes ? [[PDFDocument alloc] initWithData:bytes] : nil;
    if (!document || (!document.isLocked && document.pageCount == 0)) {
        [self result:identifier value:nil error:@"PDFKit could not open this file."];
        return;
    }
    while (document.isLocked) {
        NSAlert *alert = [[NSAlert alloc] init];
        alert.messageText = @"Unlock PDF";
        alert.informativeText = @"Enter the password for this document.";
        NSSecureTextField *password = [[NSSecureTextField alloc] initWithFrame:NSMakeRect(0,0,240,24)];
        alert.accessoryView = password;
        [alert addButtonWithTitle:@"Unlock"];
        [alert addButtonWithTitle:@"Cancel"];
        [alert.window setInitialFirstResponder:password];
        if ([alert runModal] != NSAlertFirstButtonReturn) {
            [self result:identifier value:nil error:nil];
            return;
        }
        [document unlockWithPassword:password.stringValue];
    }
    NSString *key = data[@"key"];
    if (!key.length) {
        [self result:identifier value:nil error:@"The PDF tab is no longer available."];
        return;
    }
    if (self.readerPDFs.count >= 12 && !self.readerPDFs[key]) {
        for (NSString *older in [self.readerPDFs allKeys]) if (![older isEqualToString:self.visiblePDFKey]) {
            [self.readerPDFs removeObjectForKey:older];break;
        }
    }
    self.readerPDFs[key] = document;
    BOOL searchable = NO;
    for (NSUInteger index=0; index<MIN(8,document.pageCount); index++) {
        NSString *string = [[document pageAtIndex:index].string stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
        if (string.length) { searchable=YES; break; }
    }
    [self result:identifier value:@{@"pages":@(document.pageCount),@"searchable":@(searchable)} error:nil];
}

- (void)pdfAction:(NSDictionary *)data reply:(NSString *)identifier {
    NSString *action = data[@"action"];
    if (!self.visiblePDFKey || ![self.visiblePDFKey isEqualToString:data[@"key"]]) {
        [self result:identifier value:nil error:nil];
        return;
    }
    id value = data[@"value"];
    NSString *message = nil;
    if ([action isEqualToString:@"prev"]) [self.pdfView goToPreviousPage:nil];
    else if ([action isEqualToString:@"next"]) [self.pdfView goToNextPage:nil];
    else if ([action isEqualToString:@"page"]) {
        NSInteger page = [value integerValue];
        if (page >= 1 && (NSUInteger)page <= self.pdfView.document.pageCount)
            [self.pdfView goToPage:[self.pdfView.document pageAtIndex:(NSUInteger)(page-1)]];
    } else if ([action isEqualToString:@"fit"]) {
        self.pdfView.displayMode = kPDFDisplaySinglePage;
        self.pdfView.autoScales = YES;
    } else if ([action isEqualToString:@"width"]) {
        PDFPage *page = self.pdfView.currentPage;
        CGFloat width = NSWidth([page boundsForBox:self.pdfView.displayBox]);
        self.pdfView.displayMode = kPDFDisplaySinglePageContinuous;
        self.pdfView.autoScales = NO;
        if (width > 0) self.pdfView.scaleFactor = MAX(.12,(NSWidth(self.pdfView.bounds)-20)/width);
    } else if ([action isEqualToString:@"in"]) {
        self.pdfView.autoScales = NO;
        [self.pdfView zoomIn:nil];
    } else if ([action isEqualToString:@"out"]) {
        self.pdfView.autoScales = NO;
        [self.pdfView zoomOut:nil];
    } else if ([action isEqualToString:@"thumbs"]) {
        self.showThumbs = !self.showThumbs;
        [self layoutPDF];
    } else if ([action isEqualToString:@"find"]) {
        if ([value isKindOfClass:NSString.class] && [value length]) {
            if ([self.pdfQuery isEqualToString:value] && self.pdfMatches.count) {
                self.pdfMatchIndex = (self.pdfMatchIndex + 1) % self.pdfMatches.count;
            } else {
                self.pdfQuery = value;
                self.pdfMatches = [self.pdfView.document findString:value withOptions:NSCaseInsensitiveSearch];
                self.pdfMatchIndex = 0;
            }
            self.pdfView.highlightedSelections = self.pdfMatches;
            PDFSelection *selection = self.pdfMatches.count ? self.pdfMatches[self.pdfMatchIndex] : nil;
            if (selection) {
                [self.pdfView setCurrentSelection:selection animate:NO];
                [self.pdfView scrollSelectionToVisible:nil];
            }
            if (self.pdfMatches.count==1) message = @"1 match found";
            else if (self.pdfMatches.count) message = [NSString stringWithFormat:@"Match %lu of %lu",(unsigned long)self.pdfMatchIndex+1,(unsigned long)self.pdfMatches.count];
            else message = @"No matches found";
        } else {
            self.pdfQuery = nil;
            self.pdfMatches = nil;
            self.pdfView.highlightedSelections = @[];
        }
    } else if ([action isEqualToString:@"print"]) {
        if (!self.pdfView.document.allowsPrinting) {
            [self result:identifier value:nil error:@"The PDF’s permissions restrict printing."];
            return;
        }
        NSPrintOperation *op = [self.pdfView.document printOperationForPrintInfo:[NSPrintInfo.sharedPrintInfo copy]
            scalingMode:kPDFPrintPageScaleToFit autoRotate:YES];
        if (op) [op runOperation];
    }
    [self result:identifier value:@{@"page":@([self pageIndex]),@"message":message ?: @""} error:nil];
}

- (void)slideExport:(NSString *)method data:(NSDictionary *)data reply:(NSString *)identifier {
    NSString *key = data[@"job"];
    if (!key.length) {
        [self result:identifier value:nil error:@"No slide export is active."];
        return;
    }
    if ([method isEqualToString:@"slidesBegin"]) {
        self.slideJobs[key] = [[PDFDocument alloc] init];
        self.jobSizes[key] = [NSValue valueWithSize:NSMakeSize([data[@"width"] doubleValue],[data[@"height"] doubleValue])];
    } else if ([method isEqualToString:@"slidesAbort"]) {
        [self.slideJobs removeObjectForKey:key];
        [self.jobSizes removeObjectForKey:key];
    } else {
        PDFDocument *document = self.slideJobs[key];
        if (!document) {
            [self result:identifier value:nil error:@"The slide export expired."];
            return;
        }
        if ([method isEqualToString:@"slidesPage"]) {
            NSData *bytes = [[NSData alloc] initWithBase64EncodedString:data[@"bytes"] ?: @"" options:0];
            NSImage *image = bytes ? [[NSImage alloc] initWithData:bytes] : nil;
            if (image) image.size = [self.jobSizes[key] sizeValue];
            PDFPage *page = image ? [[PDFPage alloc] initWithImage:image] : nil;
            if (!page) {
                [self result:identifier value:nil error:@"A slide page could not be generated."];
                return;
            }
            [document insertPage:page atIndex:document.pageCount];
        } else {
            [self.slideJobs removeObjectForKey:key];
            [self.jobSizes removeObjectForKey:key];
            if ([data[@"exportPDF"] boolValue]) {
                [self destination:data extension:@"pdf" completion:^(NSURL *url) {
                    if(url) [self writeBytes:document.dataRepresentation to:url reply:identifier];
                    else [self result:identifier value:nil error:nil];
                }];
            } else {
                NSPrintOperation *op = [document printOperationForPrintInfo:[NSPrintInfo.sharedPrintInfo copy]
                    scalingMode:kPDFPrintPageScaleToFit autoRotate:YES];
                [self printOperation:op export:NO data:data reply:identifier];
            }
            return;
        }
    }
    [self result:identifier value:@YES error:nil];
}

- (void)userContentController:(WKUserContentController *)controller didReceiveScriptMessage:(WKScriptMessage *)message {
    (void)controller;
    if (![message.body isKindOfClass:NSDictionary.class] || !message.frameInfo.isMainFrame) return;
    NSDictionary *body = message.body;
    NSString *identifier=body[@"id"], *method=body[@"method"];
    NSDictionary *data = body[@"data"];
    if (![identifier isKindOfClass:NSString.class] || ![method isKindOfClass:NSString.class] || ![data isKindOfClass:NSDictionary.class]) return;
    if ([method isEqualToString:@"ready"]) {
        [self recovery:method data:data reply:identifier];
    } else if ([method isEqualToString:@"startupComplete"]) {
        self.ready = YES;
        [self result:identifier value:@YES error:nil];
        if (self.incoming.count) {
            NSArray<NSString *> *paths = [self.incoming copy];
            [self.incoming removeAllObjects];
            [self sendFunction:@"nativeOpenPaths" arguments:@[paths]];
        }
    } else if ([@[@"open",@"openReader",@"image",@"preset"] containsObject:method]) {
        [self choose:method data:data reply:identifier];
    } else if ([method isEqualToString:@"updateWorkspaceState"]) {
        NSArray *paths = data[@"paths"];
        NSString *active = data[@"active"];
        NSNumber *activeReader = data[@"activeReader"];
        NSMutableArray *entries = [NSMutableArray array];
        if ([paths isKindOfClass:NSArray.class]) {
            for (NSDictionary *entry in paths) {
                if (entries.count >= 150) break;
                if (![entry isKindOfClass:NSDictionary.class] || ![entry[@"path"] isKindOfClass:NSString.class] ||
                    ![entry[@"path"] hasPrefix:@"/"] || ![entry[@"reader"] isKindOfClass:NSNumber.class]) continue;
                [entries addObject:@{@"path":entry[@"path"],@"reader":entry[@"reader"]}];
            }
        }
        NSDictionary *state = @{
            @"paths":entries,
            @"active":[active isKindOfClass:NSString.class] ? active : @"",
            @"activeReader":[activeReader isKindOfClass:NSNumber.class] ? activeReader : @NO
        };
        NSUserDefaults *defaults = NSUserDefaults.standardUserDefaults;
        [defaults setObject:state forKey:@"StillroomOpenFiles"];
#if defined(STILLROOM_ENABLE_SPARKLE)
        if (self.pendingUpdateBuild) {
            [defaults setObject:@{@"build":self.pendingUpdateBuild,@"state":state} forKey:@"StillroomRestoreAfterUpdate"];
        }
#endif
        [self result:identifier value:@YES error:nil];
    } else if ([method isEqualToString:@"updateWorkspaceRestored"]) {
        [NSUserDefaults.standardUserDefaults removeObjectForKey:@"StillroomRestoreAfterUpdate"];
        [self result:identifier value:@YES error:nil];
    } else if ([method isEqualToString:@"officeConvert"]) {
        [self convertOffice:data reply:identifier];
    } else if ([method isEqualToString:@"officeStat"]) {
        [self officeStat:[NSURL fileURLWithPath:data[@"path"]] reply:identifier];
    } else if ([method isEqualToString:@"officeWrite"]) {
        [self officeWrite:data reply:identifier];
    } else if ([method isEqualToString:@"chooseOfficeSave"]) {
        NSString *format = data[@"format"];
        if (![@[@"doc",@"docx",@"ppt",@"pptx"] containsObject:format]) {
            [self result:identifier value:nil error:@"Choose an Office file format."];
            return;
        }
        [self destination:data extension:format completion:^(NSURL *url) {
            if (url) [self officeStat:url reply:identifier];
            else [self result:identifier value:nil error:nil];
        }];
    } else if ([method isEqualToString:@"rtfText"]) {
        NSData *bytes = [[NSData alloc] initWithBase64EncodedString:data[@"bytes"] ?: @"" options:0];
        NSError *error = nil;
        NSAttributedString *contents = [[NSAttributedString alloc] initWithData:bytes options:@{NSDocumentTypeDocumentAttribute:NSRTFTextDocumentType} documentAttributes:nil error:&error];
        [self result:identifier value:contents.string error:contents ? nil : error.localizedDescription ?: @"This RTF file is damaged."];
    } else if ([method isEqualToString:@"zoomEnabled"]) {
        self.zoomEnabled = [data[@"value"] boolValue];
        [self result:identifier value:@YES error:nil];
    } else if ([method isEqualToString:@"save"]) {
        NSString *extension=data[@"format"];
        if (![@[@"pdf",@"json"] containsObject:extension]) {
            [self result:identifier value:nil error:@"This format is unavailable."];
            return;
        }
        [self destination:data extension:extension completion:^(NSURL *url) {
            if (!url) { [self result:identifier value:nil error:nil]; return; }
            dispatch_async(self.fileQueue, ^{
                NSData *bytes = [[NSData alloc] initWithBase64EncodedString:data[@"bytes"] ?: @"" options:0];
                dispatch_async(dispatch_get_main_queue(), ^{[self writeBytes:bytes to:url reply:identifier];});
            });
        }];
    } else if ([method hasPrefix:@"recovery"] || [method isEqualToString:@"legacyRecoveryClear"]) {
        [self recovery:method data:data reply:identifier];
    } else if ([method isEqualToString:@"documentEdited"]) {
        self.window.documentEdited = [data[@"value"] boolValue];
        [self result:identifier value:@YES error:nil];
    } else if ([method isEqualToString:@"closeWindow"]) {
        [self result:identifier value:@YES error:nil];
        [self.window performClose:nil];
    } else if ([method isEqualToString:@"closeDiscarded"]) {
        [self result:identifier value:@YES error:nil];
        if (self.closeSaving) [self finishClose];
    } else if ([method isEqualToString:@"closeCancel"]) {
        [self cancelClose];
        [self result:identifier value:@YES error:nil];
    } else if ([method isEqualToString:@"close"]) {
        [self result:identifier value:@YES error:nil];
        if (self.closeSaving && !self.window.isDocumentEdited) [self finishClose];
        else [self cancelClose];
    } else if ([method isEqualToString:@"appearance"]) {
        NSString *mode = data[@"value"];
        self.window.appearance = [mode isEqualToString:@"dark"] ? [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua] :
            [mode isEqualToString:@"light"] ? [NSAppearance appearanceNamed:NSAppearanceNameAqua] : nil;
        [self result:identifier value:@YES error:nil];
    } else if ([method isEqualToString:@"fullscreen"] || [method isEqualToString:@"exitFullscreen"]) {
        BOOL full = (self.window.styleMask & NSWindowStyleMaskFullScreen) != 0;
        BOOL enter = [method isEqualToString:@"fullscreen"] && !full;
        if (enter || full) [self.window toggleFullScreen:nil];
        [self result:identifier value:@(enter) error:nil];
    } else if ([method isEqualToString:@"clipboard"]) {
        [self result:identifier value:[NSPasteboard.generalPasteboard stringForType:NSPasteboardTypeString] error:nil];
    } else if ([method isEqualToString:@"link"]) {
        NSURL *url = [NSURL URLWithString:data[@"url"] ?: @""];
        BOOL opened = SafeExternalURL(url) && [NSWorkspace.sharedWorkspace openURL:url];
        [self result:identifier value:@(opened) error:opened ? nil : @"This link could not be opened."];
    } else if ([method isEqualToString:@"printDoc"]) {
        [self printDocument:data reply:identifier];
    } else if ([method hasPrefix:@"slides"]) {
        [self slideExport:method data:data reply:identifier];
    } else if ([method isEqualToString:@"pdfPrepare"]) {
        [self preparePDF:data reply:identifier];
    } else if ([method isEqualToString:@"pdfActivate"]) {
        NSString *key = data[@"key"];
        PDFDocument *document = key.length ? self.readerPDFs[key] : nil;
        if (document) {
            BOOL changed = ![self.visiblePDFKey isEqualToString:key];
            self.visiblePDFKey = key;
            if (changed) {
                self.pdfView.document = document;
                self.pdfQuery = nil;
                self.pdfMatches = nil;
                self.pdfView.displayMode = kPDFDisplaySinglePageContinuous;
                self.pdfView.autoScales = YES;
            }
        }
        [self result:identifier value:@(document != nil) error:nil];
    } else if ([method isEqualToString:@"pdfFrame"]) {
        [self positionPDF:data];
        [self result:identifier value:@YES error:nil];
    } else if ([method isEqualToString:@"pdfShow"] || [method isEqualToString:@"pdfHide"]) {
        self.pdfHost.hidden = [method isEqualToString:@"pdfHide"];
        [self result:identifier value:@YES error:nil];
    } else if ([method isEqualToString:@"pdfDrop"]) {
        NSString *key = data[@"key"];
        if (key.length) [self.readerPDFs removeObjectForKey:key];
        if ([self.visiblePDFKey isEqualToString:key]) {
            self.visiblePDFKey = nil;
            self.pdfView.document = nil;
            self.pdfQuery = nil;
            self.pdfMatches = nil;
        }
        [self result:identifier value:@YES error:nil];
    } else if ([method isEqualToString:@"pdfAction"]) {
        [self pdfAction:data reply:identifier];
    } else {
        [self result:identifier value:nil error:@"This command is unavailable."];
    }
}
@end

int main(int argc, const char *argv[]) {
    (void)argc; (void)argv;
    @autoreleasepool {
        NSApplication *application = NSApplication.sharedApplication;
        [application setActivationPolicy:NSApplicationActivationPolicyRegular];
        __attribute__((objc_precise_lifetime)) StillroomController *controller = [[StillroomController alloc] init];
        application.delegate = controller;
        [application run];
    }
    return 0;
}
