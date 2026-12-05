// Verifies an mp4 decodes: prints tracks/duration and saves frames at the given seconds as PNGs.
// Build: swiftc -O docs/video/probe.swift -o /tmp/probe   Usage: probe <in.mp4> <outDir> <t1> <t2> ...
import Foundation
import AVFoundation
import ImageIO
import UniformTypeIdentifiers

let a = CommandLine.arguments
let asset = AVURLAsset(url: URL(fileURLWithPath: a[1]))
let v = asset.tracks(withMediaType: .video), au = asset.tracks(withMediaType: .audio)
print("duration \(String(format: "%.2f", CMTimeGetSeconds(asset.duration)))s | video tracks \(v.count) \(v.first.map { "\(Int($0.naturalSize.width))x\(Int($0.naturalSize.height)) @\(Int($0.nominalFrameRate))fps ~\(Int($0.estimatedDataRate / 1000))kbps" } ?? "") | audio tracks \(au.count) \(au.first.map { "~\(Int($0.estimatedDataRate / 1000))kbps" } ?? "")")
let gen = AVAssetImageGenerator(asset: asset)
gen.requestedTimeToleranceBefore = .zero; gen.requestedTimeToleranceAfter = .zero
try? FileManager.default.createDirectory(atPath: a[2], withIntermediateDirectories: true)
for t in a.dropFirst(3).compactMap({ Double($0) }) {
  do {
    let img = try gen.copyCGImage(at: CMTime(seconds: t, preferredTimescale: 600), actualTime: nil)
    let url = URL(fileURLWithPath: "\(a[2])/t\(Int(t * 10)).png") as CFURL
    let dest = CGImageDestinationCreateWithURL(url, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(dest, img, nil); CGImageDestinationFinalize(dest); print("frame @\(t)s ok")
  } catch { print("frame @\(t)s FAILED: \(error.localizedDescription)") }
}
