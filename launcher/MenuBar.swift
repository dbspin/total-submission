// Total Submission — menu bar controller.
//
// Starts, watches and stops the local server, shows the app in its own window,
// and runs the weekly update check.
//
// It runs in one of two modes:
//
//   App mode    — inside "Total Submission.app" (scripts/build-macos-app.sh).
//                 The bundle carries its own Node runtime and server under
//                 Contents/Resources, and this controller starts, watches and
//                 stops that server itself. Nothing needs to be installed.
//                 The app shows in its own window (a WKWebView on the local
//                 server) with a Dock icon and normal Mac menus, not in a
//                 browser. There is no menu-bar icon: everything it used to
//                 offer lives in the Total Submission and File menus.
//
//   Agent mode  — compiled by scripts/install-macos.sh (the older, non-.app
//                 install). The server runs as a LaunchAgent and this controller
//                 only reports on it from a small menu-bar icon, because that
//                 install has no window or Dock icon of its own.
//
// Built with: swiftc -O -o build/TotalSubmissionMenuBar launcher/MenuBar.swift -framework AppKit

import AppKit
import Foundation
import ServiceManagement
import WebKit

let defaultPort = ProcessInfo.processInfo.environment["TOTAL_SUBMISSION_PORT"] ?? "4317"
let serverURL = URL(string: "http://127.0.0.1:\(defaultPort)/api/health")!
let appURL = URL(string: "http://127.0.0.1:\(defaultPort)/focus")!
let agentLabel = "ie.totalsubmission.agent"

let supportDir = FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent("Library/Application Support/Total Submission", isDirectory: true)
let dataDir = supportDir.appendingPathComponent("data", isDirectory: true)
let logsDir = FileManager.default.homeDirectoryForCurrentUser
    .appendingPathComponent("Library/Logs/TotalSubmission", isDirectory: true)
let pidFile = supportDir.appendingPathComponent("server.pid")

struct Health {
    var healthy: Bool
    var openDeadlines: Int
    var thisWeek: Int
    var unread: Int
    var opportunities: Int
    var error: String?
    /// Settings → Notifications. Off unless the person turned them on.
    var desktopNotifications = false
    /// Settings → Updates. Defaults to on when the server doesn't say (older builds).
    var autoUpdateCheck = true
}

/// The Node runtime and server that ship inside the .app, if this is one.
struct BundledServer {
    let node: URL
    let appDir: URL

    static func find() -> BundledServer? {
        guard let resources = Bundle.main.resourceURL else { return nil }
        let node = resources.appendingPathComponent("node")
        let appDir = resources.appendingPathComponent("app", isDirectory: true)
        let fm = FileManager.default
        guard fm.isExecutableFile(atPath: node.path),
              fm.fileExists(atPath: appDir.appendingPathComponent("server.js").path)
        else { return nil }
        return BundledServer(node: node, appDir: appDir)
    }
}

/// Starts and supervises the bundled server (app mode only).
final class ServerSupervisor {
    private let bundled: BundledServer
    private var process: Process?
    /// A server left running by an earlier launch that quit without stopping it.
    private var adoptedPID: pid_t?
    private var stopping = false
    private var recentCrashes: [Date] = []
    var onChange: (() -> Void)?

    init(bundled: BundledServer) {
        self.bundled = bundled
    }

    /// Starts the server unless one already answers on the port.
    func start(alreadyRunning: Bool) {
        if alreadyRunning {
            // Keep the PID if it is a server we started before; otherwise it is
            // someone else's (for example the old LaunchAgent install).
            if let text = try? String(contentsOf: pidFile, encoding: .utf8),
               let pid = pid_t(text.trimmingCharacters(in: .whitespacesAndNewlines)),
               kill(pid, 0) == 0 {
                adoptedPID = pid
            }
            return
        }
        launch()
    }

    private func launch() {
        let fm = FileManager.default
        try? fm.createDirectory(at: dataDir, withIntermediateDirectories: true)
        try? fm.createDirectory(at: logsDir, withIntermediateDirectories: true)

        let process = Process()
        process.executableURL = bundled.node
        process.arguments = [bundled.appDir.appendingPathComponent("server.js").path]
        process.currentDirectoryURL = bundled.appDir
        process.environment = [
            "NODE_ENV": "production",
            "PORT": defaultPort,
            "HOSTNAME": "127.0.0.1",
            "TOTAL_SUBMISSION_DATA_DIR": dataDir.path,
            "PATH": "/usr/bin:/bin:/usr/sbin:/sbin",
            "HOME": fm.homeDirectoryForCurrentUser.path,
            // Only used to prefill "Report a problem"; no personal data.
            "TOTAL_SUBMISSION_BUILD": Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "0",
            "TOTAL_SUBMISSION_MACOS": ProcessInfo.processInfo.operatingSystemVersionString,
        ]
        process.standardOutput = Self.appendHandle(logsDir.appendingPathComponent("server.log"))
        process.standardError = Self.appendHandle(logsDir.appendingPathComponent("server.err.log"))
        process.terminationHandler = { [weak self] finished in
            DispatchQueue.main.async { self?.exited(finished) }
        }

        do {
            try process.run()
            self.process = process
            try? String(process.processIdentifier).write(to: pidFile, atomically: true, encoding: .utf8)
        } catch {
            NSLog("Total Submission: could not start server: \(error)")
        }
        onChange?()
    }

    /// A handle that appends to a log file, creating it if needed.
    private static func appendHandle(_ url: URL) -> FileHandle {
        if !FileManager.default.fileExists(atPath: url.path) {
            FileManager.default.createFile(atPath: url.path, contents: nil)
        }
        guard let handle = try? FileHandle(forWritingTo: url) else {
            return FileHandle.nullDevice
        }
        handle.seekToEndOfFile()
        return handle
    }

    private func exited(_ finished: Process) {
        guard finished === process else { return }
        process = nil
        try? FileManager.default.removeItem(at: pidFile)
        if stopping { return }

        // Restart after a crash, but give up if it keeps crashing so the
        // menu shows "Stopped" instead of spinning.
        let now = Date()
        recentCrashes = recentCrashes.filter { now.timeIntervalSince($0) < 120 } + [now]
        if recentCrashes.count <= 5 {
            DispatchQueue.main.asyncAfter(deadline: .now() + 3) { [weak self] in
                guard let self, !self.stopping, self.process == nil else { return }
                self.launch()
            }
        }
        onChange?()
    }

    func stop() {
        stopping = true
        if let process, process.isRunning {
            process.terminate()
            // Give Node a moment to close the database cleanly.
            let deadline = Date().addingTimeInterval(5)
            while process.isRunning && Date() < deadline {
                usleep(100_000)
            }
            if process.isRunning { kill(process.processIdentifier, SIGKILL) }
        } else if let pid = adoptedPID {
            kill(pid, SIGTERM)
        }
        process = nil
        adoptedPID = nil
        try? FileManager.default.removeItem(at: pidFile)
    }

    func restart() {
        stop()
        stopping = false
        recentCrashes = []
        // An adopted server may need a moment to release the port.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { [weak self] in
            self?.launch()
        }
    }
}

final class Controller: NSObject, NSApplicationDelegate {
    // Agent mode only. In the .app there is no status item.
    private var statusItem: NSStatusItem?
    private let menu = NSMenu()
    // Items in the app's main menu that change with state (app mode only).
    var installUpdateItem: NSMenuItem?
    var loginItem: NSMenuItem?
    private var timer: Timer?
    private var latest: Health?
    private var supervisor: ServerSupervisor?
    private var updater: Updater?
    private var updateTimer: Timer?
    private var mainWindow: MainWindow?

    private var appMode: Bool { supervisor != nil }

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.setActivationPolicy(.accessory)

        if BundledServer.find() == nil {
            let item = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
            item.button?.imagePosition = .imageLeading
            item.button?.toolTip = "Total Submission"
            menu.autoenablesItems = false
            item.menu = menu
            statusItem = item
        }

        if let bundled = BundledServer.find() {
            // A proper app: Dock icon, menus, its own window.
            NSApp.setActivationPolicy(.regular)
            NSApp.mainMenu = MainWindow.buildMainMenu(target: self)
            let window = MainWindow()
            mainWindow = window
            window.showStarting()
            NSApp.activate(ignoringOtherApps: true)

            let supervisor = ServerSupervisor(bundled: bundled)
            supervisor.onChange = { [weak self] in self?.refresh() }
            self.supervisor = supervisor

            // Is a server already up (an earlier launch, or the old install)?
            fetchHealth { [weak self] health in
                guard let self else { return }
                supervisor.start(alreadyRunning: health.healthy)
                self.openWhenReady()
            }

            // Forget any GitHub token an older build stored: the repository is
            // public now, so updates never need one and none is ever sent.
            Updater.removeLegacyToken()

            // Look for a newer build about once a week (Settings → Updates can
            // turn this off). The first look is shortly after launch; after that
            // an hourly tick checks whether a week has passed, so a Mac that is
            // left running or only opened now and then both get a check.
            let updater = Updater()
            updater.onChange = { [weak self] in self?.rebuild() }
            self.updater = updater
            DispatchQueue.main.asyncAfter(deadline: .now() + 30) { [weak self] in
                self?.checkForUpdatesIfDue()
            }
            updateTimer = Timer.scheduledTimer(withTimeInterval: 3600, repeats: true) { [weak self] _ in
                self?.checkForUpdatesIfDue()
            }
        } else {
            refresh()
        }

        timer = Timer.scheduledTimer(withTimeInterval: 30, repeats: true) { [weak self] _ in
            self?.refresh()
        }
    }

    // Double-clicking an update file (.tsshare) someone sent: hand its bytes to
    // the local server, which merges it, then show the project it belongs to.
    // The server may still be starting, so this retries for a while.
    func application(_ sender: NSApplication, openFiles filenames: [String]) {
        let files = filenames.filter { ($0 as NSString).pathExtension.lowercased() == "tsshare" }
        guard !files.isEmpty else {
            sender.reply(toOpenOrPrint: .failure)
            return
        }
        sender.reply(toOpenOrPrint: .success)
        for file in files { takeInUpdate(path: file, attempt: 0) }
    }

    private func takeInUpdate(path: String, attempt: Int) {
        guard let data = FileManager.default.contents(atPath: path),
              let url = URL(string: "http://127.0.0.1:\(defaultPort)/api/share/update") else { return }
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.httpBody = data
        request.timeoutInterval = 60
        request.setValue("update", forHTTPHeaderField: "x-total-submission")
        request.setValue("application/octet-stream", forHTTPHeaderField: "content-type")
        URLSession.shared.dataTask(with: request) { [weak self] body, response, error in
            DispatchQueue.main.async {
                guard let self else { return }
                if error != nil || (response as? HTTPURLResponse)?.statusCode == nil {
                    // Server not up yet.
                    if attempt < 40 {
                        DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.takeInUpdate(path: path, attempt: attempt + 1) }
                    }
                    return
                }
                var message = "That file could not be opened."
                var href: String?
                if let body, let json = try? JSONSerialization.jsonObject(with: body) as? [String: Any] {
                    message = (json["message"] as? String) ?? message
                    if (json["ok"] as? Bool) == true { href = json["href"] as? String }
                }
                self.openApp()
                if let href {
                    let base = href.components(separatedBy: "#").first ?? href
                    let note = message.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? ""
                    self.mainWindow?.load(path: "\(base)?shared=\(note)#shared")
                } else {
                    let alert = NSAlert()
                    alert.messageText = "Couldn't open the update"
                    alert.informativeText = message
                    alert.runModal()
                }
            }
        }.resume()
    }

    // Clicking the Dock icon or opening the app again brings the window back.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        openApp()
        return false
    }

    // Closing the window leaves the app and its server running (as in most Mac
    // apps), so the scheduled checks carry on; Quit (⌘Q) stops everything.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool {
        false
    }

    func applicationWillTerminate(_ notification: Notification) {
        supervisor?.stop()
    }

    /// Polls until the server answers, then shows the app in its window.
    private func openWhenReady(attempt: Int = 0) {
        fetchHealth { [weak self] health in
            guard let self else { return }
            self.latest = health
            self.rebuild()
            if health.healthy {
                if let mainWindow = self.mainWindow {
                    mainWindow.loadApp()
                } else {
                    NSWorkspace.shared.open(appURL)
                }
            } else if attempt < 60 {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1) {
                    self.openWhenReady(attempt: attempt + 1)
                }
            } else {
                self.mainWindow?.showProblem(health.error ?? "The server did not start.")
            }
        }
    }

    private func fetchHealth(_ completion: @escaping (Health) -> Void) {
        var request = URLRequest(url: serverURL)
        request.timeoutInterval = 4

        URLSession.shared.dataTask(with: request) { data, response, error in
            var health = Health(
                healthy: false, openDeadlines: 0, thisWeek: 0, unread: 0, opportunities: 0,
                error: error?.localizedDescription ?? "Server not running"
            )

            if let data,
               let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                health.healthy = object["healthy"] as? Bool ?? false
                health.error = object["error"] as? String
                if let deadlines = object["deadlines"] as? [String: Any] {
                    health.openDeadlines = deadlines["open"] as? Int ?? 0
                    health.thisWeek = deadlines["thisWeek"] as? Int ?? 0
                }
                if let unread = object["notifications"] as? [String: Any] {
                    health.unread = unread["unread"] as? Int ?? 0
                    health.desktopNotifications = unread["desktop"] as? Bool ?? false
                }
                if let db = object["database"] as? [String: Any] {
                    health.opportunities = db["opportunities"] as? Int ?? 0
                }
                if let updates = object["updates"] as? [String: Any] {
                    health.autoUpdateCheck = updates["autoCheck"] as? Bool ?? true
                }
            } else if response == nil {
                health.error = "Server not running"
            }

            DispatchQueue.main.async { completion(health) }
        }.resume()
    }

    private func refresh() {
        fetchHealth { [weak self] health in
            guard let self else { return }
            self.latest = health
            self.rebuild()
        }
    }

    private func rebuild() {
        if appMode {
            refreshAppMenuItems()
            return
        }
        guard let statusItem else { return }
        let health = latest
        let running = health?.healthy ?? false

        statusItem.button?.image = NSImage(
            systemSymbolName: running ? "square.stack.3d.up.fill" : "square.stack.3d.up.slash",
            accessibilityDescription: running
                ? "Total Submission is running"
                : "Total Submission is not running"
        )
        statusItem.button?.image?.isTemplate = true

        menu.removeAllItems()

        let headline: String
        if health == nil {
            headline = "Starting…"
        } else if running {
            headline = "Running · \(health?.opportunities ?? 0) opportunities"
        } else {
            headline = health?.error.map { "Stopped — \($0)" } ?? "Stopped"
        }
        addItem(headline, action: nil, enabled: false)

        if running {
            let week = health?.thisWeek ?? 0
            addItem(
                week == 0
                    ? "No deadlines this week"
                    : "\(week) deadline\(week == 1 ? "" : "s") this week",
                action: nil,
                enabled: false
            )
            addItem("\(health?.openDeadlines ?? 0) open with dates", action: nil, enabled: false)
            if let unread = health?.unread, unread > 0 {
                addItem(
                    "\(unread) unread notification\(unread == 1 ? "" : "s")",
                    action: nil,
                    enabled: false
                )
            }
        }

        menu.addItem(.separator())
        addItem("Open Total Submission", action: #selector(openApp), key: "o")
        addItem("Open data folder", action: #selector(openDataFolder))

        menu.addItem(.separator())
        addItem("Restart server", action: #selector(restartServer))
        addItem("Quit menu bar", action: #selector(quit), key: "q")
    }

    /// Keeps the two state-dependent items in the app's menu current: the
    /// "Open at Login" tick, and "Install Update…", which only shows when a
    /// newer build has been found.
    private func refreshAppMenuItems() {
        loginItem?.state = SMAppService.mainApp.status == .enabled ? .on : .off
        guard let item = installUpdateItem else { return }
        if let update = updater?.available {
            let busy = updater?.busy ?? false
            item.title = busy ? "Downloading Build \(update.build)…" : "Install Update (Build \(update.build))…"
            item.isEnabled = !busy
            item.isHidden = false
        } else {
            item.isHidden = true
        }
    }

    private func addItem(_ title: String, action: Selector?, key: String = "", enabled: Bool = true) {
        let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
        item.target = action == nil ? nil : self
        item.isEnabled = enabled
        menu.addItem(item)
    }

    @objc func openApp() {
        if let mainWindow {
            mainWindow.show()
            if latest?.healthy == true { mainWindow.loadAppIfNeeded() }
        } else {
            NSWorkspace.shared.open(appURL)
        }
    }

    @objc func openSettings() {
        openApp()
        mainWindow?.load(path: "/settings")
    }

    /// Opens a new GitHub issue in the browser with the app version and macOS
    /// version filled in. Nothing is sent from here; you edit and submit it yourself.
    @objc func reportProblem() {
        let info = Bundle.main.infoDictionary ?? [:]
        let version = info["CFBundleShortVersionString"] as? String ?? "unknown"
        let build = info["CFBundleVersion"] as? String ?? "unknown"
        let macos = ProcessInfo.processInfo.operatingSystemVersionString
        let body = """
        **What happened?**


        **What did you expect?**


        **Steps to reproduce**
        1.

        **About this copy** (added automatically; no personal data)
        - App: \(version) (build \(build))
        - macOS: \(macos)
        """
        var parts = URLComponents(string: "https://github.com/\(updater?.repository ?? "dbspin/total-submission")/issues/new")
        parts?.queryItems = [
            URLQueryItem(name: "labels", value: "bug"),
            URLQueryItem(name: "body", value: body),
        ]
        if let url = parts?.url { NSWorkspace.shared.open(url) }
    }

    @objc func openDataFolder() {
        try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        NSWorkspace.shared.open(dataDir)
    }

    @objc func restartServer() {
        if let supervisor {
            supervisor.restart()
        } else {
            let process = Process()
            process.executableURL = URL(fileURLWithPath: "/bin/launchctl")
            process.arguments = ["kickstart", "-k", "gui/\(getuid())/\(agentLabel)"]
            try? process.run()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) {
            self.refresh()
            self.mainWindow?.reload()
        }
    }

    @objc func toggleLoginItem() {
        let service = SMAppService.mainApp
        do {
            if service.status == .enabled {
                try service.unregister()
            } else {
                try service.register()
            }
        } catch {
            let alert = NSAlert()
            alert.messageText = "Could not change the login item"
            alert.informativeText = "\(error.localizedDescription)\n\nMove Total Submission to the Applications folder and try again."
            NSApp.activate(ignoringOtherApps: true)
            alert.runModal()
        }
        rebuild()
    }

    /// The quiet weekly check: no window, no sound. A newer build shows up as
    /// "Install Update…" in the Total Submission menu and as one notification per build.
    private func checkForUpdatesIfDue() {
        guard let updater, !updater.busy else { return }
        // The setting lives in the app's database; if the server isn't up yet,
        // wait for the next tick rather than guess.
        guard let health = latest, health.healthy, health.autoUpdateCheck else { return }
        guard updater.checkIsDue() else { return }
        updater.check { [weak self] result in
            guard case let .success(update?) = result else { return }
            // With Mac notifications off, Install Update still appears in the menu.
            self?.announceQuietly(update, banner: health.desktopNotifications)
        }
    }

    private func announceQuietly(_ update: AvailableUpdate, banner: Bool) {
        guard banner else { return }
        let defaults = UserDefaults.standard
        guard defaults.integer(forKey: "updateAnnouncedBuild") < update.build else { return }
        defaults.set(update.build, forKey: "updateAnnouncedBuild")
        let script = "display notification \"Choose Install Update in the Total Submission menu.\" "
            + "with title \"Total Submission\" subtitle \"Build \(update.build) is ready\""
        Updater.run("/usr/bin/osascript", ["-e", script])
    }

    @objc func checkForUpdates() {
        guard let updater else { return }
        updater.check { [weak self] result in
            switch result {
            case let .success(update?):
                self?.confirmInstall(update)
            case .success(nil):
                self?.showAlert("Total Submission is up to date", "This is build \(updater.currentBuild).")
            case let .failure(error):
                self?.showAlert("Could not check for updates", error.localizedDescription)
            }
        }
    }

    @objc func installUpdate() {
        guard let update = updater?.available, updater?.busy == false else { return }
        confirmInstall(update)
    }

    private func confirmInstall(_ update: AvailableUpdate) {
        guard let updater else { return }
        let alert = NSAlert()
        alert.messageText = "Install build \(update.build)?"
        let notes = update.notes.trimmingCharacters(in: .whitespacesAndNewlines)
        alert.informativeText = (notes.isEmpty ? "" : String(notes.prefix(600)) + "\n\n")
            + "Total Submission will stop, update and reopen. Your data is not touched."
        alert.addButton(withTitle: "Install and Restart")
        alert.addButton(withTitle: "Later")
        NSApp.activate(ignoringOtherApps: true)
        guard alert.runModal() == .alertFirstButtonReturn else { return }

        updater.install(update, prepareToQuit: { [weak self] in
            self?.supervisor?.stop()
        }, failed: { [weak self] error in
            self?.showAlert("The update did not install", error.localizedDescription)
        })
    }

    private func showAlert(_ title: String, _ message: String) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = message
        NSApp.activate(ignoringOtherApps: true)
        alert.runModal()
    }

    @objc private func quit() {
        NSApp.terminate(nil)
    }
}

// MARK: - Window

/// The app's own window: a web view on the local server, with the few things
/// a browser would otherwise do (downloads, file pickers, dialogs, links out).
final class MainWindow: NSObject, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandlerWithReply {
    let window: NSWindow
    let webView: WKWebView
    private var loadedApp = false
    private var downloadDestinations: [ObjectIdentifier: URL] = [:]

    override init() {
        // macOS spell checking in the app's text boxes: red underlines as you type,
        // suggestions on right-click. WebKit starts with it off and reads these
        // keys when the web view is made. Registered, not set, so a choice made
        // in Edit → Spelling and Grammar wins. The languages and dictionary are
        // the ones set in System Settings → Keyboard.
        UserDefaults.standard.register(defaults: ["WebContinuousSpellCheckingEnabled": true])

        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.preferences.isElementFullscreenEnabled = true
        webView = WKWebView(frame: .zero, configuration: config)
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsMagnification = true
        if #available(macOS 13.3, *) {
            webView.isInspectable = true
        }

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1280, height: 860),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "Total Submission"
        window.minSize = NSSize(width: 720, height: 480)
        window.isReleasedWhenClosed = false
        window.tabbingMode = .disallowed
        window.contentView = webView
        if !window.setFrameUsingName("TotalSubmissionMain") {
            window.center()
        }
        window.setFrameAutosaveName("TotalSubmissionMain")
        super.init()

        window.delegate = self
        webView.navigationDelegate = self
        webView.uiDelegate = self
        // The Settings page asks for a system folder picker through this. It is the way into
        // iCloud Drive: macOS lets the app use a folder the person picked in its own window.
        webView.configuration.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "tsNative")
    }

    func show() {
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    func showStarting() {
        page(title: "Starting…", body: "Total Submission is getting ready. This takes a few seconds.")
        show()
    }

    func showProblem(_ message: String) {
        loadedApp = false
        page(
            title: "Total Submission didn't start",
            body: "\(message)<br><br>Try <b>File ▸ Restart Server</b>. Logs are in ~/Library/Logs/TotalSubmission."
        )
        show()
    }

    func loadApp() {
        loadedApp = true
        webView.load(URLRequest(url: appURL))
    }

    func loadAppIfNeeded() {
        if !loadedApp { loadApp() }
    }

    func load(path: String) {
        guard let url = URL(string: "http://127.0.0.1:\(defaultPort)\(path)") else { return }
        loadedApp = true
        webView.load(URLRequest(url: url))
    }

    func reload() {
        if loadedApp { webView.reload() }
    }

    private func page(title: String, body: String) {
        let html = """
        <!doctype html><html><head><meta charset="utf-8"><style>
        html,body{height:100%;margin:0}
        body{display:flex;align-items:center;justify-content:center;background:#d6d6d0;
             font:15px -apple-system,system-ui,sans-serif;color:#111}
        .card{background:#fafaf7;border:3px solid #111;box-shadow:8px 8px 0 #111;padding:28px 32px;max-width:460px}
        h1{font-size:22px;margin:0 0 10px;font-weight:900}
        p{margin:0;line-height:1.5}
        .led{display:inline-block;width:10px;height:10px;border-radius:50%;background:#ff5c00;
             border:2px solid #111;margin-right:8px;animation:b 1s infinite}
        @keyframes b{50%{opacity:.3}}
        </style></head><body><div class="card"><h1><span class="led"></span>\(title)</h1><p>\(body)</p></div></body></html>
        """
        webView.loadHTMLString(html, baseURL: nil)
    }

    // MARK: Links

    private func isLocal(_ url: URL) -> Bool {
        if url.scheme == "about" || url.scheme == "blob" || url.scheme == "data" { return true }
        guard url.scheme == "http" || url.scheme == "https" else { return false }
        return url.host == "127.0.0.1" || url.host == "localhost"
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = navigationAction.request.url else { return decisionHandler(.cancel) }
        if navigationAction.shouldPerformDownload { return decisionHandler(.download) }
        if isLocal(url) || navigationAction.targetFrame?.isMainFrame == false && url.scheme != "mailto" {
            return decisionHandler(.allow)
        }
        // Websites, mailto: and webcal: links go to the Mac's own apps.
        NSWorkspace.shared.open(url)
        decisionHandler(.cancel)
    }

    // target="_blank" and window.open: local pages stay in this window.
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = navigationAction.request.url {
            if isLocal(url) {
                webView.load(navigationAction.request)
            } else {
                NSWorkspace.shared.open(url)
            }
        }
        return nil
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        let disposition = (navigationResponse.response as? HTTPURLResponse)?
            .value(forHTTPHeaderField: "Content-Disposition")?.lowercased() ?? ""
        if disposition.hasPrefix("attachment") || !navigationResponse.canShowMIMEType {
            decisionHandler(.download)
        } else {
            decisionHandler(.allow)
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let code = (error as NSError).code
        // Cancelled loads and loads turned into downloads are not failures.
        if code == NSURLErrorCancelled || code == 102 { return }
        showProblem(error.localizedDescription)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    // MARK: Downloads

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let fm = FileManager.default
        let folder = fm.urls(for: .downloadsDirectory, in: .userDomainMask).first
            ?? fm.homeDirectoryForCurrentUser
        let name = suggestedFilename.isEmpty ? "download" : suggestedFilename
        let base = (name as NSString).deletingPathExtension
        let ext = (name as NSString).pathExtension
        var target = folder.appendingPathComponent(name)
        var n = 2
        while fm.fileExists(atPath: target.path) {
            target = folder.appendingPathComponent(ext.isEmpty ? "\(base) \(n)" : "\(base) \(n).\(ext)")
            n += 1
        }
        downloadDestinations[ObjectIdentifier(download)] = target
        completionHandler(target)
    }

    func downloadDidFinish(_ download: WKDownload) {
        if let target = downloadDestinations.removeValue(forKey: ObjectIdentifier(download)) {
            NSWorkspace.shared.activateFileViewerSelecting([target])
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloadDestinations.removeValue(forKey: ObjectIdentifier(download))
        let alert = NSAlert()
        alert.messageText = "The download failed"
        alert.informativeText = error.localizedDescription
        alert.beginSheetModal(for: window)
    }

    // MARK: File pickers and dialogs

    /// Messages from the app's own pages (localhost only). Today: `chooseFolder`.
    func userContentController(
        _ userContentController: WKUserContentController,
        didReceive message: WKScriptMessage,
        replyHandler: @escaping (Any?, String?) -> Void
    ) {
        let host = message.frameInfo.request.url?.host
        guard host == "localhost" || host == "127.0.0.1",
              let body = message.body as? [String: Any],
              body["action"] as? String == "chooseFolder" else {
            replyHandler(nil, "not allowed")
            return
        }
        let panel = NSOpenPanel()
        panel.canChooseFiles = false
        panel.canChooseDirectories = true
        panel.canCreateDirectories = true
        panel.allowsMultipleSelection = false
        panel.prompt = "Use This Folder"
        panel.message = (body["message"] as? String) ?? "Choose a folder"
        // Start at what is already typed, else iCloud Drive, else the home folder.
        let typed = ((body["start"] as? String) ?? "").replacingOccurrences(of: "~", with: NSHomeDirectory())
        let icloud = NSHomeDirectory() + "/Library/Mobile Documents/com~apple~CloudDocs"
        var isDir: ObjCBool = false
        for candidate in [typed, (typed as NSString).deletingLastPathComponent, icloud] where !candidate.isEmpty {
            if FileManager.default.fileExists(atPath: candidate, isDirectory: &isDir), isDir.boolValue {
                panel.directoryURL = URL(fileURLWithPath: candidate)
                break
            }
        }
        panel.beginSheetModal(for: window) { response in
            if response == .OK, let url = panel.url {
                // Touch it from the app itself, so any macOS question is asked here, in front of the person.
                _ = try? FileManager.default.contentsOfDirectory(atPath: url.path)
                replyHandler(url.path, nil)
            } else {
                replyHandler(NSNull(), nil)
            }
        }
    }

    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = true
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = message
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (Bool) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        alert.beginSheetModal(for: window) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping (String?) -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = prompt
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 300, height: 24))
        field.stringValue = defaultText ?? ""
        alert.accessoryView = field
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        alert.window.initialFirstResponder = field
        alert.beginSheetModal(for: window) {
            completionHandler($0 == .alertFirstButtonReturn ? field.stringValue : nil)
        }
    }

    // MARK: Menu actions
    // Sent to the first responder; AppKit asks the key window's delegate,
    // which is this object, before giving up.

    @objc func goBack(_ sender: Any?) { webView.goBack() }
    @objc func goForward(_ sender: Any?) { webView.goForward() }
    @objc func reloadPage(_ sender: Any?) { webView.reload() }
    @objc func zoomIn(_ sender: Any?) { webView.pageZoom = min(webView.pageZoom + 0.1, 3) }
    @objc func zoomOut(_ sender: Any?) { webView.pageZoom = max(webView.pageZoom - 0.1, 0.5) }
    @objc func actualSize(_ sender: Any?) { webView.pageZoom = 1 }
    @objc func goTo(_ sender: NSMenuItem) {
        if let path = sender.representedObject as? String { load(path: path) }
    }

    /// The menu bar at the top of the screen while the app is in front.
    static func buildMainMenu(target: Controller) -> NSMenu {
        let main = NSMenu()

        func submenu(_ title: String, _ build: (NSMenu) -> Void) {
            let item = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            let menu = NSMenu(title: title)
            build(menu)
            item.submenu = menu
            main.addItem(item)
        }

        func add(_ menu: NSMenu, _ title: String, _ action: Selector?, _ key: String = "",
                 _ modifiers: NSEvent.ModifierFlags = .command, target: AnyObject? = nil) -> NSMenuItem {
            let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
            item.keyEquivalentModifierMask = modifiers
            item.target = target
            menu.addItem(item)
            return item
        }

        submenu("Total Submission") { m in
            _ = add(m, "About Total Submission", #selector(NSApplication.orderFrontStandardAboutPanel(_:)))
            m.addItem(.separator())
            _ = add(m, "Settings…", #selector(Controller.openSettings), ",", target: target)
            _ = add(m, "Check for Updates…", #selector(Controller.checkForUpdates), target: target)
            let install = add(m, "Install Update…", #selector(Controller.installUpdate), target: target)
            install.isHidden = true
            target.installUpdateItem = install
            _ = add(m, "Report a Problem…", #selector(Controller.reportProblem), target: target)
            m.addItem(.separator())
            let login = add(m, "Open at Login", #selector(Controller.toggleLoginItem), target: target)
            login.state = SMAppService.mainApp.status == .enabled ? .on : .off
            target.loginItem = login
            m.addItem(.separator())
            _ = add(m, "Hide Total Submission", #selector(NSApplication.hide(_:)), "h")
            _ = add(m, "Hide Others", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option])
            _ = add(m, "Show All", #selector(NSApplication.unhideAllApplications(_:)))
            m.addItem(.separator())
            _ = add(m, "Quit Total Submission", #selector(NSApplication.terminate(_:)), "q")
        }

        submenu("File") { m in
            _ = add(m, "Open Data Folder", #selector(Controller.openDataFolder), target: target)
            _ = add(m, "Restart Server", #selector(Controller.restartServer), target: target)
            m.addItem(.separator())
            _ = add(m, "Close Window", #selector(NSWindow.performClose(_:)), "w")
        }

        submenu("Edit") { m in
            _ = add(m, "Undo", Selector(("undo:")), "z")
            _ = add(m, "Redo", Selector(("redo:")), "z", [.command, .shift])
            m.addItem(.separator())
            _ = add(m, "Cut", #selector(NSText.cut(_:)), "x")
            _ = add(m, "Copy", #selector(NSText.copy(_:)), "c")
            _ = add(m, "Paste", #selector(NSText.paste(_:)), "v")
            _ = add(m, "Select All", #selector(NSText.selectAll(_:)), "a")
            m.addItem(.separator())
            // The standard Mac submenu. The web view handles these actions and
            // ticks the ones that are on.
            let spelling = NSMenu(title: "Spelling and Grammar")
            _ = add(spelling, "Show Spelling and Grammar", #selector(NSText.showGuessPanel(_:)), ":")
            _ = add(spelling, "Check Document Now", #selector(NSText.checkSpelling(_:)), ";")
            spelling.addItem(.separator())
            _ = add(spelling, "Check Spelling While Typing", #selector(NSTextView.toggleContinuousSpellChecking(_:)))
            _ = add(spelling, "Check Grammar With Spelling", #selector(NSTextView.toggleGrammarChecking(_:)))
            _ = add(spelling, "Correct Spelling Automatically", #selector(NSTextView.toggleAutomaticSpellingCorrection(_:)))
            add(m, "Spelling and Grammar", nil).submenu = spelling
        }

        submenu("View") { m in
            _ = add(m, "Reload", #selector(MainWindow.reloadPage(_:)), "r")
            m.addItem(.separator())
            _ = add(m, "Actual Size", #selector(MainWindow.actualSize(_:)), "0")
            _ = add(m, "Zoom In", #selector(MainWindow.zoomIn(_:)), "+")
            _ = add(m, "Zoom Out", #selector(MainWindow.zoomOut(_:)), "-")
            m.addItem(.separator())
            _ = add(m, "Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control])
        }

        submenu("Go") { m in
            _ = add(m, "Back", #selector(MainWindow.goBack(_:)), "[")
            _ = add(m, "Forward", #selector(MainWindow.goForward(_:)), "]")
            m.addItem(.separator())
            // ⌘1–⌘7 go through /nav/N, which picks the Nth tab that is not hidden
            // in Settings → Your profile, so the numbers match the keys on screen.
            for index in 1...7 {
                let item = add(m, "Tab \(index)", #selector(MainWindow.goTo(_:)), "\(index)")
                item.representedObject = "/nav/\(index)"
            }
        }

        submenu("Window") { m in
            _ = add(m, "Minimize", #selector(NSWindow.performMiniaturize(_:)), "m")
            _ = add(m, "Zoom", #selector(NSWindow.performZoom(_:)))
            m.addItem(.separator())
            _ = add(m, "Total Submission", #selector(Controller.openApp), "0", [.command, .option], target: target)
            NSApp.windowsMenu = m
        }

        return main
    }
}

// MARK: - Updates

/// A newer build published as a GitHub release.
struct AvailableUpdate {
    let build: Int
    let name: String
    let notes: String
    let assetURL: URL
}

enum UpdateError: LocalizedError {
    case http(Int, String)
    case noAsset(String)
    case install(String)

    var errorDescription: String? {
        switch self {
        case let .http(code, message):
            if code == 403 || code == 429 { return "GitHub is limiting requests from this network right now. Try again later." }
            if code == 404 { return "No release found yet." }
            return "GitHub answered \(code): \(message)"
        case let .noAsset(name):
            return "The latest release has no \(name)."
        case let .install(message):
            return message
        }
    }
}

/// Checks GitHub releases for a newer build and installs it in place.
///
/// Releases are tagged `build-<number>` and carry `Total-Submission-<arch>.zip`
/// (see scripts/release-mac.sh). The repository is public, so no credentials
/// are sent. An older build asked for a GitHub token and kept it in the login
/// Keychain; `removeLegacyToken` deletes that entry and nothing reads it.
final class Updater: NSObject {
    private static let legacyKeychainService = "ie.totalsubmission.github"
    private static let legacyKeychainAccount = "totalsubmission"
    private static let lastCheckKey = "updateLastCheck"
    static let checkInterval: TimeInterval = 7 * 24 * 3600

    let repository: String
    let currentBuild: Int
    private(set) var available: AvailableUpdate?
    private(set) var busy = false
    var onChange: (() -> Void)?

    #if arch(arm64)
    let arch = "arm64"
    #else
    let arch = "x86_64"
    #endif

    override init() {
        let info = Bundle.main.infoDictionary ?? [:]
        repository = info["TSUpdateRepository"] as? String ?? "dbspin/total-submission"
        currentBuild = Int(info["CFBundleVersion"] as? String ?? "0") ?? 0
        super.init()
    }

    /// Deletes the token an older build saved. Harmless when there is none.
    static func removeLegacyToken() {
        _ = run("/usr/bin/security", [
            "delete-generic-password", "-a", legacyKeychainAccount, "-s", legacyKeychainService,
        ])
    }

    /// True when a week has passed since the last successful check.
    func checkIsDue(now: Date = Date()) -> Bool {
        guard let last = UserDefaults.standard.object(forKey: Self.lastCheckKey) as? Date else { return true }
        return now.timeIntervalSince(last) >= Self.checkInterval || last > now
    }

    @discardableResult
    static func run(_ tool: String, _ arguments: [String]) -> (status: Int32, output: String) {
        let process = Process()
        process.executableURL = URL(fileURLWithPath: tool)
        process.arguments = arguments
        let pipe = Pipe()
        process.standardOutput = pipe
        process.standardError = Pipe()
        do { try process.run() } catch { return (-1, "") }
        let data = pipe.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        return (process.terminationStatus, String(data: data, encoding: .utf8) ?? "")
    }

    // MARK: Check

    private lazy var session = URLSession(configuration: .ephemeral)

    private func request(_ url: URL, accept: String) -> URLRequest {
        var request = URLRequest(url: url)
        request.setValue(accept, forHTTPHeaderField: "Accept")
        request.setValue("2022-11-28", forHTTPHeaderField: "X-GitHub-Api-Version")
        request.setValue("TotalSubmission/\(currentBuild)", forHTTPHeaderField: "User-Agent")
        request.timeoutInterval = 30
        return request
    }

    /// Looks for a newer release. Calls back on the main queue.
    func check(_ completion: @escaping (Result<AvailableUpdate?, Error>) -> Void) {
        let url = URL(string: "https://api.github.com/repos/\(repository)/releases/latest")!
        session.dataTask(with: request(url, accept: "application/vnd.github+json")) { [weak self] data, response, error in
            guard let self else { return }
            let result: Result<AvailableUpdate?, Error>
            if let error {
                result = .failure(error)
            } else if let http = response as? HTTPURLResponse, http.statusCode != 200 {
                let message = (try? JSONSerialization.jsonObject(with: data ?? Data()) as? [String: Any])?["message"] as? String
                result = .failure(UpdateError.http(http.statusCode, message ?? ""))
            } else {
                result = Result { try self.parse(data ?? Data()) }
            }
            DispatchQueue.main.async {
                if case let .success(update) = result {
                    UserDefaults.standard.set(Date(), forKey: Self.lastCheckKey)
                    self.available = update
                    self.onChange?()
                }
                completion(result)
            }
        }.resume()
    }

    private func parse(_ data: Data) throws -> AvailableUpdate? {
        guard let release = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let tag = release["tag_name"] as? String,
              tag.hasPrefix("build-"),
              let build = Int(tag.dropFirst("build-".count))
        else { return nil }
        guard build > currentBuild else { return nil }

        let wanted = "Total-Submission-\(arch).zip"
        let assets = release["assets"] as? [[String: Any]] ?? []
        guard let asset = assets.first(where: { $0["name"] as? String == wanted }),
              let api = asset["url"] as? String, let assetURL = URL(string: api)
        else { throw UpdateError.noAsset(wanted) }

        return AvailableUpdate(
            build: build,
            name: release["name"] as? String ?? tag,
            notes: release["body"] as? String ?? "",
            assetURL: assetURL
        )
    }

    // MARK: Install

    /// Downloads the update, checks it, and swaps it in once this app quits.
    /// `prepareToQuit` stops the server; then the app terminates and a small
    /// script moves the new copy into place and opens it.
    func install(_ update: AvailableUpdate, prepareToQuit: @escaping () -> Void,
                 failed: @escaping (Error) -> Void) {
        guard !busy else { return }
        let current = Bundle.main.bundleURL
        let parent = current.deletingLastPathComponent()
        guard FileManager.default.isWritableFile(atPath: parent.path) else {
            failed(UpdateError.install("Can't replace the app in \(parent.path). Move Total Submission to your Applications folder and try again."))
            return
        }
        if current.path.contains("/AppTranslocation/") {
            failed(UpdateError.install("macOS is running this copy from a temporary place. Drag Total Submission into Applications, open it from there, and try again."))
            return
        }

        busy = true
        onChange?()
        let fail: (Error) -> Void = { error in
            DispatchQueue.main.async {
                self.busy = false
                self.onChange?()
                failed(error)
            }
        }

        session.downloadTask(with: request(update.assetURL, accept: "application/octet-stream")) { file, response, error in
            if let error { return fail(error) }
            guard let http = response as? HTTPURLResponse, http.statusCode == 200, let file else {
                return fail(UpdateError.http((response as? HTTPURLResponse)?.statusCode ?? 0, "download failed"))
            }

            let fm = FileManager.default
            let work = fm.temporaryDirectory.appendingPathComponent("TotalSubmissionUpdate-\(update.build)", isDirectory: true)
            try? fm.removeItem(at: work)
            do {
                try fm.createDirectory(at: work, withIntermediateDirectories: true)
            } catch { return fail(error) }
            let zip = work.appendingPathComponent("update.zip")
            do { try fm.moveItem(at: file, to: zip) } catch { return fail(error) }

            let unzip = Self.run("/usr/bin/ditto", ["-x", "-k", zip.path, work.path])
            let newApp = work.appendingPathComponent(current.lastPathComponent)
            guard unzip.status == 0, fm.fileExists(atPath: newApp.path) else {
                return fail(UpdateError.install("The downloaded update could not be unpacked."))
            }

            // Same app, newer build, intact signature — or nothing changes.
            let info = NSDictionary(contentsOf: newApp.appendingPathComponent("Contents/Info.plist"))
            guard info?["CFBundleIdentifier"] as? String == Bundle.main.bundleIdentifier,
                  Int(info?["CFBundleVersion"] as? String ?? "") == update.build
            else { return fail(UpdateError.install("The download is not a Total Submission build \(update.build).")) }
            guard Self.run("/usr/bin/codesign", ["--verify", "--strict", newApp.path]).status == 0 else {
                return fail(UpdateError.install("The downloaded app failed its signature check."))
            }
            _ = Self.run("/usr/bin/xattr", ["-dr", "com.apple.quarantine", newApp.path])

            // Swap after this process exits; keep the old copy until the new
            // one is in place, and put it back if the move fails.
            let script = """
            #!/bin/sh
            while kill -0 \(getpid()) 2>/dev/null; do sleep 0.2; done
            OLD="$1"; NEW="$2"; BACKUP="$1.previous"
            rm -rf "$BACKUP"
            mv "$OLD" "$BACKUP" || exit 1
            if mv "$NEW" "$OLD"; then
              rm -rf "$BACKUP"
            else
              mv "$BACKUP" "$OLD"
            fi
            open "$OLD"
            """
            let scriptURL = work.appendingPathComponent("swap.sh")
            do {
                try script.write(to: scriptURL, atomically: true, encoding: .utf8)
            } catch { return fail(error) }

            let swap = Process()
            swap.executableURL = URL(fileURLWithPath: "/bin/sh")
            swap.arguments = [scriptURL.path, current.path, newApp.path]
            do { try swap.run() } catch { return fail(error) }

            DispatchQueue.main.async {
                prepareToQuit()
                NSApp.terminate(nil)
            }
        }.resume()
    }
}

let application = NSApplication.shared
let controller = Controller()
application.delegate = controller
application.run()
