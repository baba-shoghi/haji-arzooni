// Encodes a JPEG frame sequence + a WAV into an H.264/AAC mp4 using only macOS frameworks.
// Build: swiftc -O docs/video/encode.swift -o /tmp/encode
// Usage: encode <framesDir> <fps> <audio.wav> <out.mp4> [videoBitrate=4000000]
import Foundation
import AVFoundation
import CoreVideo
import CoreGraphics
import ImageIO

let a = CommandLine.arguments
guard a.count >= 5, let fps = Int32(a[2]) else { print("usage: encode <framesDir> <fps> <audio.wav> <out.mp4> [videoBitrate]"); exit(2) }
let bitrate = a.count > 5 ? Int(a[5]) ?? 4_000_000 : 4_000_000
let dir = a[1], wavPath = a[3], outPath = a[4]
let files = try FileManager.default.contentsOfDirectory(atPath: dir).filter { $0.hasPrefix("f") && $0.hasSuffix(".jpg") }.sorted()
guard !files.isEmpty else { print("no frames"); exit(1) }
let W = 1920, H = 1080

try? FileManager.default.removeItem(atPath: outPath)
let writer = try AVAssetWriter(outputURL: URL(fileURLWithPath: outPath), fileType: .mp4)

let vIn = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: W, AVVideoHeightKey: H,
  AVVideoCompressionPropertiesKey: [AVVideoAverageBitRateKey: bitrate, AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel, AVVideoMaxKeyFrameIntervalKey: 60],
])
vIn.expectsMediaDataInRealTime = false
let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: vIn, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: W, kCVPixelBufferHeightKey as String: H,
])
writer.add(vIn)

let aIn = AVAssetWriterInput(mediaType: .audio, outputSettings: [AVFormatIDKey: kAudioFormatMPEG4AAC, AVNumberOfChannelsKey: 2, AVSampleRateKey: 44100, AVEncoderBitRateKey: 192_000])
aIn.expectsMediaDataInRealTime = false
writer.add(aIn)

let asset = AVURLAsset(url: URL(fileURLWithPath: wavPath))
let reader = try AVAssetReader(asset: asset)
let track = asset.tracks(withMediaType: .audio)[0]
let rOut = AVAssetReaderTrackOutput(track: track, outputSettings: [
  AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false,
  AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 2,
])
reader.add(rOut)
reader.startReading()
writer.startWriting()
writer.startSession(atSourceTime: .zero)

let cs = CGColorSpace(name: CGColorSpace.sRGB)!
func pixelBuffer(_ path: String) -> CVPixelBuffer? {
  guard let src = CGImageSourceCreateWithURL(URL(fileURLWithPath: path) as CFURL, nil), let img = CGImageSourceCreateImageAtIndex(src, 0, nil),
        let pool = adaptor.pixelBufferPool else { return nil }
  var pb: CVPixelBuffer?
  guard CVPixelBufferPoolCreatePixelBuffer(nil, pool, &pb) == kCVReturnSuccess, let buf = pb else { return nil }
  CVPixelBufferLockBaseAddress(buf, [])
  defer { CVPixelBufferUnlockBaseAddress(buf, []) }
  guard let ctx = CGContext(data: CVPixelBufferGetBaseAddress(buf), width: W, height: H, bitsPerComponent: 8, bytesPerRow: CVPixelBufferGetBytesPerRow(buf),
                            space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
  ctx.interpolationQuality = .high
  ctx.draw(img, in: CGRect(x: 0, y: 0, width: W, height: H))
  return buf
}

let group = DispatchGroup()
var idx = 0, vDone = false, aDone = false

group.enter()
vIn.requestMediaDataWhenReady(on: DispatchQueue(label: "video")) {
  while vIn.isReadyForMoreMediaData && idx < files.count {
    autoreleasepool {
      if let pb = pixelBuffer(dir + "/" + files[idx]) { adaptor.append(pb, withPresentationTime: CMTime(value: Int64(idx), timescale: fps)) }
    }
    idx += 1
  }
  if idx >= files.count && !vDone { vDone = true; vIn.markAsFinished(); group.leave() }
}

group.enter()
aIn.requestMediaDataWhenReady(on: DispatchQueue(label: "audio")) {
  while aIn.isReadyForMoreMediaData && !aDone {
    if let sb = rOut.copyNextSampleBuffer() { aIn.append(sb) } else { aDone = true; aIn.markAsFinished(); group.leave() }
  }
}

group.wait()
let sem = DispatchSemaphore(value: 0)
writer.finishWriting { sem.signal() }
sem.wait()
print(writer.status == .completed ? "done: \(outPath) (\(files.count) frames @ \(fps) fps)" : "failed: \(String(describing: writer.error))")
exit(writer.status == .completed ? 0 : 1)
