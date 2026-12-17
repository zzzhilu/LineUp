import Foundation

func check(_ condition: Bool, _ message: String) throws {
    if !condition { throw Problem("FAIL "+message) }
}
func rejects(_ block: () throws -> Void) throws {
    do { try block() } catch { return }
    throw Problem("Unsafe test was accepted")
}
@main struct Test {
    static func main() throws {
        let fm = FileManager.default
        let temp = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? fm.removeItem(at:temp) }
        let root = temp.appendingPathComponent("課程")
        try fm.createDirectory(at:root,withIntermediateDirectories:true)
        let video = root.appendingPathComponent("A.mov")
        let original = Data("synthetic local video bytes".utf8)
        try original.write(to:video)
        let time = Int64((try video.resourceValues(forKeys:[.contentModificationDateKey]).contentModificationDate!).timeIntervalSince1970 * 1_000)
        let clip = Clip(path:"A.mov",bytes:Int64(original.count),modifiedMs:time,tags:[studentPrefix+"小安",starTag],slots:[0])
        let input = Manifest(format:"LineUp.Finder",version:1,sourceFolder:"課程",clips:[clip])
        let fixture = temp.appendingPathComponent("test.lineup")
        try JSONEncoder().encode(input).write(to:fixture)
        let plan = try Manifest.read(fixture)
        let engine = try Engine(root:root,storage:temp.appendingPathComponent("log"))
        // Round-trip without existing metadata and across a fresh engine instance.
        let clean = try engine.preview(plan)
        try engine.apply(clean)
        let reopened = try Engine(root:root,storage:temp.appendingPathComponent("log"))
        try check(try reopened.canUndo(),"persistent journal")
        try reopened.undo()
        try withVideo(root,clip) { fd,_ in try check(try readTags(fd).isEmpty,"restore untagged file") }
        let user = ["客戶\n3","LineUp・舊標籤\n1"]
        try withVideo(root,clip) { fd,_ in try writeTags(fd,user) }
        let inconsistent = Clip(path:clip.path,bytes:clip.bytes+1,modifiedMs:time,tags:[],slots:[])
        try rejects { _ = try engine.preview(Manifest(format:input.format,version:1,sourceFolder:"課程",clips:[inconsistent])) }
        let first = try engine.preview(plan)
        try check(first.count == 1 && first[0].additions.count == 2 && first[0].removals.isEmpty,"preview")
        try engine.apply(first)
        let verifyURL = URL(fileURLWithPath:video.path)
        let names = try verifyURL.resourceValues(forKeys:[.tagNamesKey]).tagNames ?? []
        print("Foundation reads",names)
        try check(Set(names)==Set(["客戶","LineUp・舊標籤",studentPrefix+"小安",starTag]),"Finder tags")
        try check(try engine.preview(plan).allSatisfy { !$0.changed },"idempotence")
        try engine.undo()
        try withVideo(root,clip) { fd,_ in try check(try readTags(fd)==user,"restore user tags") }
        try engine.apply(first)
        let replacement = Clip(path:clip.path,bytes:clip.bytes,modifiedMs:time,tags:[rejectTag],slots:[])
        let next = try engine.preview(Manifest(format:input.format,version:1,sourceFolder:"課程",clips:[replacement]))
        try check(next[0].removals.count == 2 && next[0].additions.count == 1,"rename and reject")
        try engine.apply(next)
        try engine.undo()
        try withVideo(root,clip) { fd,_ in
            try check(try readTags(fd) == user+clip.desired,"restore latest")
            try writeTags(fd,user+["external\n0"])
        }
        try rejects { try engine.apply(next) }
        try check(try Data(contentsOf:video)==original,"unchanged video")
        let outside = temp.appendingPathComponent("elsewhere.mov")
        try fm.moveItem(at:video,to:outside)
        try fm.createSymbolicLink(at:video,withDestinationURL:outside)
        try rejects { _ = try engine.preview(plan) }
        try rejects { try Clip(path:"../elsewhere.mov",bytes:1,modifiedMs:1,tags:[],slots:[]).validate() }
        try rejects { try Clip(path:"A.mov",bytes:1,modifiedMs:1,tags:["other"],slots:[]).validate() }
        let raw = temp.appendingPathComponent("test.json")
        try Data("""
        {"product":"LineUp","version":3,"roster":["A","B","C","D","E","F","G","H"],"tabs":[{"fileName":"A.mov","relativePath":"課程/A.mov","fileSize":4,"lastModified":123,"assignments":[0,1],"rejected":false,"kept":true,"starred":false}]}
        """.utf8).write(to:raw)
        try check(try Manifest.read(raw).clips[0].desired == ["LineUp・學員・A\n6","LineUp・學員・B\n5","LineUp・保留\n0"],"v3 conversion")
        print("PASS Finder tags, preservation, undo, JSON, mismatch and symlink checks")
    }
}
