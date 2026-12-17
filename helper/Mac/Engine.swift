import Foundation
import CryptoKit
import Darwin

private let attr = "com.apple.metadata:_kMDItemUserTags"
func tagName(_ raw: String) -> String { String(raw.prefix { $0 != "\n" }) }
private func checked(_ value: Int32) throws -> Int32 {
    if value < 0 { throw NSError(domain:NSPOSIXErrorDomain,code:Int(errno)) }
    return value
}

// Walk each component relative to the selected directory. Never follow a link,
// reopen a path for writing, or request permission to change video bytes.
func withVideo<T>(_ root: URL, _ clip: Clip, _ body: (Int32,String) throws -> T) throws -> T {
    try clip.validate()
    var fd = try checked(open(root.path,O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC))
    defer { close(fd) }
    let parts = clip.path.components(separatedBy:"/")
    for (i,part) in parts.enumerated() {
        let flags = O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK | (i+1 < parts.count ? O_DIRECTORY : 0)
        let next = try checked(openat(fd,part,flags))
        close(fd)
        fd = next
    }
    var info = stat()
    _ = try checked(fstat(fd,&info))
    try require((info.st_mode & S_IFMT) == S_IFREG && info.st_nlink == 1, "非一般檔案或有硬連結")
    let ms = Int64(info.st_mtimespec.tv_sec)*1000 + Int64(info.st_mtimespec.tv_nsec)/1_000_000
    try require(info.st_size == clip.bytes && abs(ms - clip.modifiedMs) <= 1, "檔案大小或修改時間已不同")
    let id = "\(info.st_dev):\(info.st_ino):\(info.st_size):\(ms)"
    return try body(fd,id)
}

func readTags(_ fd: Int32) throws -> [String] {
    let n = fgetxattr(fd,attr,nil,0,0,0)
    if n < 0 && errno == ENOATTR { return [] }
    try require(n > 0 && n <= 65536, "無法讀取此磁碟的 Finder 標籤")
    var data = Data(count:n)
    let count = data.withUnsafeMutableBytes { fgetxattr(fd,attr,$0.baseAddress,n,0,0) }
    try require(count == n, "標籤已變動，請重新核對")
    guard let tags = try PropertyListSerialization.propertyList(from:data,format:nil) as? [String] else {
        throw Problem("無法辨識既有標籤，未覆寫")
    }
    return tags
}

func writeTags(_ fd: Int32, _ tags: [String]) throws {
    if tags.isEmpty {
        if fremovexattr(fd,attr,0) != 0 && errno != ENOATTR { throw NSError(domain:NSPOSIXErrorDomain,code:Int(errno)) }
    } else {
        let data = try PropertyListSerialization.data(fromPropertyList:tags,format:.binary,options:0)
        try require(data.count <= 65536, "標籤資料過大")
        _ = try checked(data.withUnsafeBytes { fsetxattr(fd,attr,$0.baseAddress,data.count,0,0) })
    }
    try require(try readTags(fd) == tags, "此磁碟無法驗證寫入結果")
}

struct Change: Codable, Identifiable {
    let clip: Clip
    let id: String
    let before, after, ownedBefore, ownedAfter: [String]
    var additions: [String] { after.filter { !before.contains($0) } }
    var removals: [String] { before.filter { !after.contains($0) } }
    var changed: Bool { before != after }
}

private struct Journal: Codable {
    var owned = [String:[String]]()
    var last = [Change]()
    var pending = false
}

struct Engine {
    let root, log: URL
    init(root: URL, storage: URL) throws {
        self.root = root
        let key = SHA256.hash(data:Data(root.standardizedFileURL.path.utf8)).map { String(format:"%02x",$0) }.joined()
        try FileManager.default.createDirectory(at:storage,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        log = storage.appendingPathComponent(key+".json")
    }
    private func load() throws -> Journal {
        guard FileManager.default.fileExists(atPath:log.path) else { return Journal() }
        return try JSONDecoder().decode(Journal.self,from:Data(contentsOf:log))
    }
    private func save(_ state: Journal) throws {
        try JSONEncoder().encode(state).write(to:log,options:.atomic)
    }
    func canUndo() throws -> Bool { try !load().last.isEmpty }
    func preview(_ manifest: Manifest) throws -> [Change] {
        try manifest.validate()
        try require(root.lastPathComponent == manifest.sourceFolder, "請選取「\(manifest.sourceFolder)」資料夾")
        let state = try load()
        try require(!state.pending,"上次同步中斷，請先復原")
        var seen = Set<String>()
        return try manifest.clips.map { clip in
            do {
                return try withVideo(root,clip) { fd,id in
                    try require(seen.insert(id).inserted,"重複的影片")
                    let before = try readTags(fd)
                    let prior = (state.owned[id] ?? []).filter { before.contains($0) }
                    let others = before.filter { !prior.contains($0) }
                    let keep = Set(others.map(tagName))
                    let own = clip.desired.filter { !keep.contains(tagName($0)) }
                    return Change(clip:clip,id:id,before:before,after:others+own,ownedBefore:prior,ownedAfter:own)
                }
            } catch { throw Problem(clip.path+" · "+error.localizedDescription) }
        }
    }
    private func verify(_ change: Change, undo: Bool, write: Bool) throws {
        do {
            try withVideo(root,change.clip) { fd,id in
                try require(change.id == id,"檔案已替換")
                let current = try readTags(fd)
                if undo && current == change.before { return }
                try require(current == (undo ? change.after : change.before),"標籤已由其他程式修改")
                if write { try writeTags(fd,undo ? change.before : change.after) }
            }
        } catch { throw Problem(change.clip.path+" · "+error.localizedDescription) }
    }
    func apply(_ changes: [Change]) throws {
        var state = try load()
        try require(!state.pending,"請先復原上次中斷的同步")
        let updates = changes.filter { $0.changed }
        if updates.isEmpty { return }
        for row in updates { try verify(row,undo:false,write:false) }
        state.last = updates
        state.pending = true
        try save(state)
        do {
            for row in updates {
                try verify(row,undo:false,write:true)
                state.owned[row.id] = row.ownedAfter.isEmpty ? nil : row.ownedAfter
            }
            state.pending = false
            try save(state)
        } catch {
            let detail = error.localizedDescription
            do { try undo() }
            catch { throw Problem(detail+"。復原未完成，請保留資料夾並重新核對。") }
            throw Problem(detail+"。已回復本次變更。")
        }
    }
    func undo() throws {
        var state = try load()
        try require(!state.last.isEmpty,"沒有可復原的紀錄")
        for row in state.last { try verify(row,undo:true,write:false) }
        for row in state.last.reversed() {
            try verify(row,undo:true,write:true)
            state.owned[row.id] = row.ownedBefore.isEmpty ? nil : row.ownedBefore
        }
        state.last = []
        state.pending = false
        try save(state)
    }
}
