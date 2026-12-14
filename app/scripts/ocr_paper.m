#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#import <ImageIO/ImageIO.h>

static NSArray *pixelBox(CGRect box, size_t width, size_t height) {
    return @[@(CGRectGetMinX(box)*width), @((1-CGRectGetMaxY(box))*height),
             @(CGRectGetMaxX(box)*width), @((1-CGRectGetMinY(box))*height)];
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        NSMutableArray *results = [NSMutableArray array];
        NSMutableArray<NSString *> *paths = [NSMutableArray array];
        NSString *cacheRoot = nil;
        for (int i=1; i<argc; i++) {
            NSString *argument = [NSString stringWithUTF8String:argv[i]];
            if ([argument hasPrefix:@"--cache-root="]) {
                cacheRoot = [argument substringFromIndex:13];
            } else if ([argument hasPrefix:@"--manifest="]) {
                NSData *data = [NSData dataWithContentsOfFile:[argument substringFromIndex:11]];
                NSArray *manifest = data ? [NSJSONSerialization JSONObjectWithData:data options:0 error:NULL] : nil;
                if ([manifest isKindOfClass:[NSArray class]]) [paths addObjectsFromArray:manifest];
            } else {
                [paths addObject:argument];
            }
        }
        NSRegularExpression *pattern = [NSRegularExpression regularExpressionWithPattern:@"\\(?[A-Ja-j][\\).．、]|\\d{1,2}[.．、\\)]" options:0 error:NULL];
        NSUInteger processed = 0;
        for (NSString *path in paths) {
          @autoreleasepool {
            if (cacheRoot) {
                NSString *directory = [cacheRoot stringByAppendingPathComponent:path.stringByDeletingLastPathComponent.lastPathComponent];
                NSString *cachePath = [directory stringByAppendingPathComponent:[path.lastPathComponent.stringByDeletingPathExtension stringByAppendingPathExtension:@"json"]];
                if ([[NSFileManager defaultManager] fileExistsAtPath:cachePath]) {
                    processed++;
                    continue;
                }
            }
            NSURL *url = [NSURL fileURLWithPath:path];
            CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)url, NULL);
            CGImageRef image = source ? CGImageSourceCreateImageAtIndex(source, 0, NULL) : NULL;
            if (!image) { [results addObject:@{@"path":path, @"error":@"Image could not be read"}]; if(source) CFRelease(source); continue; }
            size_t width=CGImageGetWidth(image), height=CGImageGetHeight(image);
            VNRecognizeTextRequest *request = [[VNRecognizeTextRequest alloc] init];
            request.recognitionLevel=VNRequestTextRecognitionLevelAccurate;
            request.usesLanguageCorrection=NO;
            request.recognitionLanguages=@[@"zh-Hans", @"en-US"];
            request.minimumTextHeight=0.003;
            VNImageRequestHandler *handler=[[VNImageRequestHandler alloc] initWithCGImage:image options:@{}];
            NSError *error=nil;
            if (![handler performRequests:@[request] error:&error]) {
                [results addObject:@{@"path":path, @"error":error.localizedDescription ?: @"OCR failed"}];
            } else {
                NSMutableArray *lines=[NSMutableArray array];
                for (VNRecognizedTextObservation *observation in request.results) {
                    VNRecognizedText *candidate=[observation topCandidates:1].firstObject;
                    if (!candidate) continue;
                    NSMutableArray *tokens=[NSMutableArray array];
                    for (NSTextCheckingResult *match in [pattern matchesInString:candidate.string options:0 range:NSMakeRange(0,candidate.string.length)]) {
                        VNRectangleObservation *box=[candidate boundingBoxForRange:match.range error:NULL];
                        if (box) [tokens addObject:@{@"text":[candidate.string substringWithRange:match.range], @"bbox":pixelBox(box.boundingBox,width,height)}];
                    }
                    [lines addObject:@{@"text":candidate.string, @"confidence":@(candidate.confidence), @"bbox":pixelBox(observation.boundingBox,width,height), @"tokens":tokens}];
                }
                [results addObject:@{@"path":path, @"width":@(width), @"height":@(height), @"lines":lines}];
            }
            if (cacheRoot && !results.lastObject[@"error"]) {
                NSString *directory = [cacheRoot stringByAppendingPathComponent:path.stringByDeletingLastPathComponent.lastPathComponent];
                [[NSFileManager defaultManager] createDirectoryAtPath:directory withIntermediateDirectories:YES attributes:nil error:NULL];
                NSString *cachePath = [directory stringByAppendingPathComponent:[path.lastPathComponent.stringByDeletingPathExtension stringByAppendingPathExtension:@"json"]];
                NSData *itemData = [NSJSONSerialization dataWithJSONObject:results.lastObject options:NSJSONWritingSortedKeys error:NULL];
                [itemData writeToFile:cachePath options:NSDataWritingAtomic error:NULL];
            }
            CGImageRelease(image); CFRelease(source);
            processed++;
            if (cacheRoot) fprintf(stderr, "OCR %lu/%lu: %s\n", (unsigned long)processed, (unsigned long)paths.count, path.lastPathComponent.UTF8String);
          }
        }
        id output = cacheRoot ? @{@"processed":@(processed), @"cacheRoot":cacheRoot, @"failed":@([[results filteredArrayUsingPredicate:[NSPredicate predicateWithBlock:^BOOL(NSDictionary *item, NSDictionary *bindings) { return item[@"error"] != nil; }]] count])} : results;
        NSData *json=[NSJSONSerialization dataWithJSONObject:output options:NSJSONWritingSortedKeys error:NULL];
        [[NSFileHandle fileHandleWithStandardOutput] writeData:json];
    }
    return 0;
}
