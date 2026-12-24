// Refuses Windows line endings in files that a server reads, before a release package is built.

package sedm

import (
	"bufio"
	"fmt"
	"io"
	"os"
	"path"
	"strings"
)

// Release hashes are computed over exact bytes. A Windows checkout with autocrlf rewrites text files to CRLF,
// so a package built from it would not match one built on Linux, and shell scripts would fail on the server.
// Text files that servers read must therefore be LF. Windows-only scripts (.ps1, .bat, .cmd) are not in the list.
var textExtensions = map[string]bool{
	".sh": true, ".bash": true, ".yaml": true, ".yml": true, ".json": true, ".sql": true, ".md": true, ".txt": true,
	".py": true, ".go": true, ".tpl": true, ".conf": true, ".service": true, ".timer": true, ".hcl": true, ".toml": true,
	".cfg": true, ".ini": true, ".env": true, ".properties": true, ".xml": true, ".html": true, ".css": true, ".js": true,
	".mjs": true, ".ts": true, ".tsx": true, ".j2": true, ".sum": true, ".mod": true, ".cnf": true, ".rules": true,
}

func isServerText(name string) bool {
	return textExtensions[strings.ToLower(path.Ext(name))]
}

// hasCRLF reports whether the file contains a carriage return directly before a line feed.
func hasCRLF(file string) (bool, error) {
	handle, err := os.Open(file)
	if err != nil {
		return false, err
	}
	defer handle.Close()
	reader := bufio.NewReaderSize(handle, 64*1024)
	previous := byte(0)
	for {
		current, err := reader.ReadByte()
		if err == io.EOF {
			return false, nil
		}
		if err != nil {
			return false, err
		}
		if previous == '\r' && current == '\n' {
			return true, nil
		}
		previous = current
	}
}

func refuseCRLF(relative, file string) error {
	if !isServerText(relative) {
		return nil
	}
	crlf, err := hasCRLF(file)
	if err != nil {
		return err
	}
	if crlf {
		return fmt.Errorf("%s has CRLF line endings. A release must use LF so its hashes match on the server. Export the source with git -c core.autocrlf=false archive", relative)
	}
	return nil
}
