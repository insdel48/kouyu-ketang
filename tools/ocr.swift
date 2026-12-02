// 用 macOS 自带的文字识别找出课本页面上每行英文的位置。
// 用法：swift tools/ocr.swift 页面.jpg [更多图片...]  → 每张图输出一行 JSON：{file, w, h, lines:[{text, conf, x, y, w, h}]}（坐标为 0~1，左上角为原点）
import Foundation
import Vision
import AppKit

for path in CommandLine.arguments.dropFirst() {
    guard let img = NSImage(contentsOfFile: path),
          let cg = img.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
        FileHandle.standardError.write("读不了图片：\(path)\n".data(using: .utf8)!); continue
    }
    let req = VNRecognizeTextRequest()
    req.recognitionLevel = .accurate
    req.recognitionLanguages = ["en-US"]
    req.usesLanguageCorrection = true
    try VNImageRequestHandler(cgImage: cg, options: [:]).perform([req])
    var lines: [[String: Any]] = []
    for o in req.results ?? [] {
        guard let c = o.topCandidates(1).first else { continue }
        let b = o.boundingBox
        lines.append(["text": c.string, "conf": c.confidence,
                      "x": b.minX, "y": 1 - b.maxY, "w": b.width, "h": b.height])
    }
    let out: [String: Any] = ["file": path, "w": cg.width, "h": cg.height, "lines": lines]
    let data = try JSONSerialization.data(withJSONObject: out, options: [.sortedKeys])
    print(String(data: data, encoding: .utf8)!)
}
