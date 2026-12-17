import SwiftUI
import UniformTypeIdentifiers

private let mint = Color(red:0.39,green:0.88,blue:0.77)
private let ink = Color(red:0.055,green:0.084,blue:0.094)

@MainActor final class Review: ObservableObject {
    @Published var manifest: Manifest?
    @Published var source = ""
    @Published var folder: URL?
    @Published var rows = [Change]()
    @Published var status = "先開啟教練端的場次資料，影片會留在原處。"
    @Published var busy = false
    @Published var canUndo = false
    @Published var failure = false
    var changes: Int { rows.filter { $0.changed }.count }
    private var access: URL?

    func choose(folderMode: Bool) {
        guard !busy else { return }
        let panel = NSOpenPanel()
        panel.canChooseFiles = !folderMode
        panel.canChooseDirectories = folderMode
        panel.allowsMultipleSelection = false
        panel.resolvesAliases = false
        panel.prompt = folderMode ? "核對資料夾" : "開啟場次"
        if !folderMode { panel.allowedContentTypes = [.json,UTType(filenameExtension:"lineup") ?? .data] }
        panel.message = folderMode ? "選擇原始影片資料夾，核對後再決定是否寫入。" : "選取 LineUp 匯出的 .lineup 或 JSON 備份。"
        guard panel.runModal() == .OK, let url = panel.url else { return }
        if folderMode {
            access?.stopAccessingSecurityScopedResource()
            access = url.startAccessingSecurityScopedResource() ? url : nil
            folder = url
            refresh()
        } else { open(url) }
    }

    func open(_ url: URL) {
        guard !busy, url.isFileURL else { return }
        let scope = url.startAccessingSecurityScopedResource()
        defer { if scope { url.stopAccessingSecurityScopedResource() } }
        rows = []
        manifest = nil
        source = ""
        do {
            manifest = try Manifest.read(url)
            source = url.lastPathComponent
            refresh()
        } catch {
            failure = true
            status = (error as? Problem)?.message ?? "無法讀取場次，請使用 LineUp 匯出的 .lineup 或 v3 JSON。"
        }
    }

    enum Action { case check, apply, undo }
    func refresh(_ action: Action = .check) {
        guard !busy else { return }
        failure = false
        canUndo = false
        let preview = rows
        rows = []
        guard let folder else { status = "請選擇「" + (manifest?.sourceFolder ?? "原始影片") + "」資料夾。"; return }
        busy = true
        status = action == .check ? "正在核對原片…" : "處理中，請保持磁碟連線…"
        let plan = manifest
        let storage = FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0].appendingPathComponent("LineUpHelper/Undo",isDirectory:true)
        Task {
            let result = await Task.detached(priority:.userInitiated) { () -> ([Change],Bool,String,Bool) in
                var undo = false
                do {
                    let disk = try Engine(root:folder,storage:storage)
                    do {
                        if action == .undo { try disk.undo() }
                        if action == .apply { try disk.apply(preview) }
                    } catch {
                        return ([],(try? disk.canUndo()) ?? false,error.localizedDescription,true)
                    }
                    undo = try disk.canUndo()
                    let prefix = action == .undo ? "已復原上次同步。" : action == .apply ? "已寫入並核對 \(preview.filter { $0.changed }.count) 支影片。" : ""
                    guard let plan else { return ([],undo,prefix+"請開啟場次資料。",false) }
                    let changes = try disk.preview(plan)
                    let count = changes.filter { $0.changed }.count
                    return (changes,undo,prefix+"已配對 \(changes.count) 支，\(count) 支待更新。",false)
                } catch { return ([],undo,error.localizedDescription,true) }
            }.value
            (rows,canUndo,status,failure) = result
            busy = false
        }
    }
}

struct Delta: View {
    let row: Change
    var body: some View {
        VStack(alignment:.leading,spacing:6) {
            Text(row.clip.path).font(.system(size:13,weight:.medium)).textSelection(.enabled)
            ForEach(row.additions,id:\.self) { raw in
                HStack(spacing:6) {
                    let colors: [Color] = [.secondary,.gray,.green,.purple,.blue,.yellow,.red,.orange]
                    Circle().fill(colors[Int(raw.suffix(1)) ?? 0]).frame(width:8,height:8)
                    Text("＋ "+tagName(raw)).foregroundStyle(mint)
                }
            }
            ForEach(row.removals,id:\.self) { raw in Text("− "+tagName(raw)).foregroundStyle(Color.orange) }
            if !row.changed {
                Text(row.clip.tags.isEmpty ? "不變更" : row.clip.tags.joined(separator:"   ")).foregroundStyle(.secondary)
            }
        }.font(.caption).frame(maxWidth:.infinity,alignment:.leading).padding(.vertical,7)
    }
}

struct Dashboard: View {
    @ObservedObject var model: Review
    @State private var confirming = false
    @State private var restoring = false
    var body: some View {
        VStack(alignment:.leading,spacing:16) {
            HStack {
                Image(systemName:"water.waves").foregroundStyle(mint).font(.title)
                Text("LineUp").font(.title.bold())
                Text("FINDER HELPER").font(.caption.weight(.semibold)).tracking(2).foregroundStyle(.secondary)
                Spacer()
                Text("0.1  /  測試版").font(.caption.monospaced()).foregroundStyle(mint)
            }
            HStack(spacing:14) {
                picker(false,"開啟場次","doc.text",model.source.isEmpty ? ".lineup 或 JSON" : model.source)
                picker(true,"選擇原片資料夾","folder",model.folder?.path ?? model.manifest?.sourceFolder ?? "選擇後預覽，不會立即寫入")
            }
            HStack {
                if model.busy { ProgressView().controlSize(.small) }
                Text(model.status).foregroundStyle(model.failure ? Color.orange : mint).textSelection(.enabled)
                Spacer()
                Button("重新核對") { model.refresh() }.disabled(model.folder == nil)
            }
            ScrollView {
                if model.rows.isEmpty {
                    VStack(spacing:12) {
                        Image(systemName:"tag").font(.largeTitle).foregroundStyle(mint)
                        Text("Finder 標籤預覽").font(.headline)
                        Text("先在 LineUp 開啟整個資料夾，再匯出場次資料。").foregroundStyle(.secondary)
                    }.padding(.top,64).frame(maxWidth:.infinity)
                } else {
                    LazyVStack(alignment:.leading) {
                        ForEach(model.rows) { row in Delta(row:row); Divider() }
                    }.padding(.horizontal,14)
                }
            }.background(.white.opacity(0.04),in:RoundedRectangle(cornerRadius:12))
            Text("只更新標籤，保留其他 Finder 標籤及原始影片。標籤含姓名，分享原片前請核對。").font(.caption).foregroundStyle(.secondary)
            HStack {
                Button("復原上次同步") { restoring = true; confirming = true }.disabled(!model.canUndo)
                Spacer()
                Button("套用至 \(model.changes) 支影片") { restoring = false; confirming = true }
                    .buttonStyle(.borderedProminent).tint(mint).foregroundColor(ink).disabled(model.changes == 0)
            }.controlSize(.large)
        }
        .padding(24).frame(minWidth:620,minHeight:540).background(ink).preferredColorScheme(.dark)
        .disabled(model.busy)
        .alert(restoring ? "復原這個資料夾上次同步的標籤？" : "確認寫入 \(model.changes) 支原片的 Finder 標籤？",isPresented:$confirming) {
            Button("取消",role:.cancel) {}
            Button(restoring ? "復原" : "確認套用") { model.refresh(restoring ? .undo : .apply) }
        } message: { Text((model.folder?.path ?? "")+"\n若標籤或原片已變動，將停止操作。") }
        .onOpenURL { url in if !confirming { model.open(url) } }
    }
    private func picker(_ folder: Bool,_ label:String,_ symbol:String,_ detail:String) -> some View {
        Button { model.choose(folderMode:folder) } label: {
            VStack(alignment:.leading,spacing:8) {
                Label(label,systemImage:symbol).font(.headline).foregroundStyle(mint)
                Text(detail).lineLimit(1).truncationMode(.middle).foregroundStyle(.secondary).help(detail)
            }.frame(maxWidth:.infinity,alignment:.leading).padding(14)
                .background(mint.opacity(0.08),in:RoundedRectangle(cornerRadius:12))
                .overlay(RoundedRectangle(cornerRadius:12).stroke(mint.opacity(0.4)))
        }.buttonStyle(.plain)
    }
}

@main struct LineUpHelper: App {
    @StateObject private var model = Review()
    var body: some Scene {
        Window("LineUp Helper",id:"review") { Dashboard(model:model) }
            .defaultSize(width:720,height:640)
    }
}
