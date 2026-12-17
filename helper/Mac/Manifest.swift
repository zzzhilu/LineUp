import Foundation

struct Problem: LocalizedError {
    let message: String
    init(_ text: String) { message = text }
    var errorDescription: String? { message }
}

func require(_ condition: Bool, _ message: String) throws {
    if !condition { throw Problem(message) }
}

let studentPrefix = "LineUp・學員・"
let rejectTag = "LineUp・淘汰", keepTag = "LineUp・保留", starTag = "LineUp・重點"
let palette = [6,5,4,1,2,7,3,0] // Finder red, yellow, blue, gray, green, orange, purple, none
let videoTypes = Set("mp4 m4v mov webm mkv avi ogv ogg 3gp 3g2 ts mts m2ts flv wmv mpg mpeg m2v vob".split(separator:" ").map(String.init))

struct Clip: Codable {
    let path: String
    let bytes: Int64
    let modifiedMs: Int64
    let tags: [String]
    let slots: [Int]?
    func validate() throws {
        let parts = path.components(separatedBy:"/")
        try require(parts.allSatisfy(validPart) && path.utf8.count < 1024 &&
            videoTypes.contains((path as NSString).pathExtension.lowercased()) &&
            bytes > 0 && modifiedMs > 0 && modifiedMs < 9_007_199_254_740_992, "影片路徑或識別資料不符：\(path)")
        let students = tags.filter { $0.hasPrefix(studentPrefix) }
        try require(tags.count <= 10 && Set(tags).count == tags.count && students.count <= 8 &&
            (!tags.contains(rejectTag) || tags.count == 1), "分類衝突：\(path)")
        for tag in tags where ![rejectTag,keepTag,starTag].contains(tag) {
            try require(tag.hasPrefix(studentPrefix) && validName(String(tag.dropFirst(studentPrefix.count))), "不支援的標籤")
        }
        if let slots {
            try require(slots.count == students.count && Set(slots).count == slots.count &&
                slots.allSatisfy { (0..<8).contains($0) }, "學員編號錯誤")
        }
    }
    var desired: [String] {
        var i = 0
        return tags.map { tag in
            var color = 0
            if tag.hasPrefix(studentPrefix) {
                if let slots { color = palette[slots[i]] }
                i += 1
            }
            return tag + "\n" + String(color)
        }
    }
}

func validPart(_ s: String) -> Bool {
    !s.isEmpty && s != "." && s != ".." && !s.contains(":") && !s.contains("\\") &&
    !s.contains("/") && s.rangeOfCharacter(from:.controlCharacters) == nil
}
func validName(_ s: String) -> Bool {
    !s.isEmpty && s.utf16.count <= 24 && s == s.trimmingCharacters(in:.whitespacesAndNewlines)
        && s.rangeOfCharacter(from:.controlCharacters) == nil
}

private struct Backup: Decodable {
    struct Tab: Decodable {
        let fileName, relativePath: String
        let fileSize, lastModified: Int64
        let assignments: [Int]
        let pendingNames, roster: [String]?
        let rejected, kept, starred: Bool
    }
    let product: String
    let version: Int
    let roster: [String]
    let tabs: [Tab]
    func convert() throws -> Manifest {
        try require(product == "LineUp" && version == 3 && roster.count == 8 && roster.allSatisfy(validName)
          && Set(roster.map { $0.lowercased() }).count == 8 && (1...128).contains(tabs.count), "需要 LineUp v3 場次備份及完整名單")
        var root = ""
        let clips = try tabs.map { t -> Clip in
            var parts = t.relativePath.components(separatedBy:"/")
            try require(parts.count >= 2 && parts.last == t.fileName, "請用「開啟資料夾」重新匯出整場資料")
            let folder = parts.removeFirst()
            try require(validPart(folder) && (root.isEmpty || root == folder), "請只選一個場次資料夾")
            root = folder
            try require((t.pendingNames ?? []).isEmpty && (t.roster ?? roster) == roster &&
              t.assignments.allSatisfy { roster.indices.contains($0) }, "有待核對的學員，請先在 LineUp 更正")
            let slots = t.rejected ? [] : t.assignments
            var tags = slots.map { studentPrefix + roster[$0] }
            if t.kept { tags.append(keepTag) }
            if t.starred { tags.append(starTag) }
            return Clip(path:parts.joined(separator:"/"),bytes:t.fileSize,modifiedMs:t.lastModified,
                        tags:t.rejected ? [rejectTag] : tags, slots:slots)
        }
        return Manifest(format:"LineUp.Finder",version:1,sourceFolder:root,clips:clips)
    }
}

struct Manifest: Codable {
    let format: String
    let version: Int
    let sourceFolder: String
    let clips: [Clip]
    static func read(_ url: URL) throws -> Manifest {
        let file = try FileHandle(forReadingFrom:url)
        defer { try? file.close() }
        let limit = 32 * 1024 * 1024
        let data = try file.read(upToCount:limit+1) ?? Data()
        try require(data.count <= limit, "資料超過 32 MB，請改匯出 .lineup")
        let decoder = JSONDecoder()
        let manifest: Manifest
        if url.pathExtension.lowercased() == "json" {
            manifest = try decoder.decode(Backup.self,from:data).convert()
        } else {
            manifest = try decoder.decode(Manifest.self,from:data)
        }
        try manifest.validate()
        return manifest
    }
    func validate() throws {
        try require(format == "LineUp.Finder" && version == 1 && validPart(sourceFolder) &&
            (1...128).contains(clips.count), "不支援的場次檔")
        var paths = Set<String>(), students = Set<String>()
        var names = [Int:String]()
        for clip in clips {
            try clip.validate()
            try require(paths.insert(clip.path.lowercased()).inserted, "清單含有重複路徑")
            let tags = clip.tags.filter { $0.hasPrefix(studentPrefix) }
            students.formUnion(tags)
            for (slot,tag) in zip(clip.slots ?? [],tags) {
                try require(names[slot] == nil || names[slot] == tag, "學員編號不一致")
                names[slot] = tag
            }
        }
        try require(students.count <= 8 && Set(names.values).count == names.count, "名單不一致")
    }
}
