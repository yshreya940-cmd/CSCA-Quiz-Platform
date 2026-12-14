import Foundation
import Vision
import ImageIO

// Local OCR supplies segmentation coordinates only; original question crops stay authoritative.
func pixelBox(_ rect: CGRect, width: Int, height: Int) -> [Double] {
    [Double(rect.minX) * Double(width), Double(1 - rect.maxY) * Double(height),
     Double(rect.maxX) * Double(width), Double(1 - rect.minY) * Double(height)]
}

var results: [[String: Any]] = []
for path in CommandLine.arguments.dropFirst() {
    do {
        let url = URL(fileURLWithPath: path)
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
            throw NSError(domain: "OCR", code: 1, userInfo: [NSLocalizedDescriptionKey: "Image could not be read"])
        }
        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        request.recognitionLanguages = ["zh-Hans", "en-US"]
        request.minimumTextHeight = 0.003
        let handler = VNImageRequestHandler(cgImage: image, options: [:])
        try handler.perform([request])
        let anchorPattern = try NSRegularExpression(pattern: #"\(?[A-Ja-j][\).．、]|\d{1,2}[.．、\)]"#)
        let lines: [[String: Any]] = (request.results ?? []).compactMap { observation in
            guard let recognized = observation.topCandidates(1).first else { return nil }
            let text = recognized.string
            var tokens: [[String: Any]] = []
            for match in anchorPattern.matches(in: text, range: NSRange(text.startIndex..., in: text)) {
                if let range = Range(match.range, in: text), let box = try? recognized.boundingBox(for: range) {
                    tokens.append(["text": String(text[range]), "bbox": pixelBox(box.boundingBox, width: image.width, height: image.height)])
                }
            }
            return ["text": text, "confidence": recognized.confidence,
                    "bbox": pixelBox(observation.boundingBox, width: image.width, height: image.height),
                    "tokens": tokens]
        }
        results.append(["path": path, "width": image.width, "height": image.height, "lines": lines])
    } catch {
        results.append(["path": path, "error": error.localizedDescription])
    }
}
let data = try JSONSerialization.data(withJSONObject: results, options: [.sortedKeys])
FileHandle.standardOutput.write(data)
