// Renders pages in WebKit and saves them as PNGs. Needs only the Command Line
// Tools: no Chrome, Playwright or Screen Recording permission.
//
//   swift scripts/screenshot.swift <width> <height> <url> <out.png> [<url> <out.png> ...]
//
// For pages of this app with sample data, use scripts/screenshots.sh.
import AppKit
import WebKit

final class Shooter: NSObject, WKNavigationDelegate {
    private var queue: [(URL, String)]
    private let web: WKWebView
    private let window: NSWindow
    private var failed = false

    init(size: NSSize, queue: [(URL, String)]) {
        self.queue = queue
        web = WKWebView(frame: NSRect(origin: .zero, size: size))
        // A window that is never shown: WebKit does not paint without one.
        window = NSWindow(contentRect: web.frame, styleMask: [.borderless], backing: .buffered, defer: false)
        window.contentView = web
        super.init()
        web.navigationDelegate = self
    }

    func next() {
        guard let (url, _) = queue.first else { exit(failed ? 1 : 0) }
        web.load(URLRequest(url: url, timeoutInterval: 120))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // Leave time for scripts and fonts, and hide the Next.js dev badge.
        web.evaluateJavaScript("document.head.insertAdjacentHTML('beforeend','<style>nextjs-portal{display:none}</style>')")
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.shoot() }
    }

    private func shoot() {
        let out = queue[0].1
        web.takeSnapshot(with: nil) { image, error in
            if let tiff = image?.tiffRepresentation,
               let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]),
               (try? png.write(to: URL(fileURLWithPath: out))) != nil {
                print("saved \(out)")
            } else {
                self.fail("no picture for \(out): \(error?.localizedDescription ?? "could not write it")")
            }
            self.queue.removeFirst()
            self.next()
        }
    }

    private func fail(_ message: String) {
        failed = true
        FileHandle.standardError.write("\(message)\n".data(using: .utf8)!)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        fail("could not load \(queue[0].0): \(error.localizedDescription)")
        queue.removeFirst()
        next()
    }
}

let args = Array(CommandLine.arguments.dropFirst())
guard args.count >= 4, args.count % 2 == 0, let width = Double(args[0]), let height = Double(args[1]) else {
    FileHandle.standardError.write("usage: screenshot.swift <width> <height> <url> <out.png> [...]\n".data(using: .utf8)!)
    exit(2)
}
var pages: [(URL, String)] = []
for i in stride(from: 2, to: args.count, by: 2) {
    guard let url = URL(string: args[i]) else { exit(2) }
    pages.append((url, args[i + 1]))
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let shooter = Shooter(size: NSSize(width: width, height: height), queue: pages)
shooter.next()
app.run()
