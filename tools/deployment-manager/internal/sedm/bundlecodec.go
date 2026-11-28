package sedm

import (
	"bufio"
	"compress/gzip"
	"errors"
	"io"
	"strings"

	"github.com/klauspost/compress/zstd"
)

const (
	// Keep signed offline distributions compatible with constrained local hosts.
	// ImportBundle separately bounds archive entries and total extracted bytes.
	BundleDecoderWindowBytes = 8 << 20
	BundleDecoderMemoryBytes = 64 << 20
)

// NewBundleWriter uses the requested distribution format. An empty format path
// selects Zstandard. Explicit .tar.gz paths retain the original archive format.
// Closing this writer finalizes its frame but does not close the supplied output.
func NewBundleWriter(outputPath string, output io.Writer) (io.WriteCloser, error) {
	if output == nil {
		return nil, errors.New("bundle output writer is required")
	}
	name := strings.ToLower(outputPath)
	if name == "" || strings.HasSuffix(name, ".tar.zst") {
		return zstd.NewWriter(output,
			zstd.WithEncoderConcurrency(1),
			zstd.WithEncoderCRC(true),
			zstd.WithEncoderLevel(zstd.SpeedDefault),
			zstd.WithWindowSize(BundleDecoderWindowBytes),
			zstd.WithZeroFrames(true),
		)
	}
	if strings.HasSuffix(name, ".tar.gz") {
		// The zero-value gzip header omits timestamps, names and comments.
		return gzip.NewWriterLevel(output, gzip.DefaultCompression)
	}
	return nil, errors.New("bundle format must be .tar.zst or .tar.gz")
}

// NewBundleReader recognizes actual frame bytes rather than trusting a filename.
// It accepts standard Zstandard and gzip frames, with bounded Zstandard decoding.
// The caller must read to EOF to validate the frame checksum. Close releases the
// decoder resources and never silently drains an untrusted stream.
func NewBundleReader(input io.Reader) (io.ReadCloser, error) {
	if input == nil {
		return nil, errors.New("bundle input reader is required")
	}
	buffered := bufio.NewReaderSize(input, 4)
	magic, err := buffered.Peek(4)
	if err != nil {
		return nil, errors.New("bundle compression header is missing or truncated")
	}
	if magic[0] == 0x28 && magic[1] == 0xb5 && magic[2] == 0x2f && magic[3] == 0xfd {
		decoder, err := zstd.NewReader(buffered,
			zstd.WithDecoderConcurrency(1),
			zstd.WithDecoderMaxWindow(BundleDecoderWindowBytes),
			zstd.WithDecoderMaxMemory(BundleDecoderMemoryBytes),
			zstd.WithDecoderLowmem(true),
			zstd.WithDecodeBuffersBelow(0),
		)
		if err != nil {
			return nil, err
		}
		return decoder.IOReadCloser(), nil
	}
	if magic[0] == 0x1f && magic[1] == 0x8b {
		return gzip.NewReader(buffered)
	}
	return nil, errors.New("unsupported bundle compression header")
}
