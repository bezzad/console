# Web clipboard behavior

- [DataTransfer](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/dom/DataTransfer.cpp) exposes a file list and a
  `Files` type when file content is available or indicated. The item list can expose kind `file`. A `text/uri-list` entry
  can also just be a web link. WebKit filters local paths from the URL data and can hide plain text when it sees file paths.
- [Cocoa file reads](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/cocoa/PasteboardCocoa.mm)
  use paths or recognized image buffers. [iOS file paths](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/ios/PasteboardIOS.mm)
  are documented in the source as coming from drag and drop. These paths do not establish that Files or Share → Copy
  supplies an uploadable ZIP or even a file indicator. Apple's documentation describes the
  [share sheet's Copy activity](https://developer.apple.com/documentation/uikit/uiactivity/activitytype-swift.struct/copytopasteboard)
  in terms of the representations provided by the source. The reported screenshot shows the result in the box,
  and cannot tell us what the clipboard event contained.
- For a textarea, [Input Events](https://www.w3.org/TR/input-events-2/) provides the text in `beforeinput.data`;
  [WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/editing/ReplaceSelectionCommand.cpp)
  uses the text-control branch instead of a rich `DataTransfer` there.
- [Async Clipboard](https://webkit.org/blog/10855/async-clipboard-api/) requires a user gesture and paste permission.
  [Current iOS WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/ios/PlatformPasteboardIOS.mm)
  also maps formats to a web-safe set; arbitrary ZIP data from another app is unavailable through this route.
- The shared composer handles the paste synchronously. A `Files` type or an item of kind `file` is enough to show
  the toast when WebKit provides no readable file. A text-only name is indistinguishable from normal text. Verified
  against the public sources; actual Files and share-sheet payloads on the reported iPhone are unverified.
