package sedm

import (
	"errors"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"syscall"
	"unsafe"
)

var kernel = syscall.NewLazyDLL("kernel32.dll")
var lockFile = kernel.NewProc("LockFileEx")
var unlockFile = kernel.NewProc("UnlockFileEx")

func lock(path string) (func(), error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	overlapped := new(syscall.Overlapped)
	result, _, _ := lockFile.Call(f.Fd(), 3, 0, 1, 0, uintptr(unsafe.Pointer(overlapped)))
	if result == 0 {
		f.Close()
		return nil, errors.New("another SEDM operation holds the lock")
	}
	return func() { unlockFile.Call(f.Fd(), 0, 1, 0, uintptr(unsafe.Pointer(overlapped))); f.Close() }, nil
}

func syncDirectory(string) error { return nil }

func privateDirectory(path string) error {
	current, err := user.Current()
	if err != nil {
		return err
	}
	if err = os.MkdirAll(path, 0700); err != nil {
		return err
	}
	// Windows ignores POSIX modes. Restrict the dedicated state directory by SID.
	tool := filepath.Join(os.Getenv("SystemRoot"), "System32", "icacls.exe")
	// Reset explicit ACEs before removing inherited entries. /grant:r alone
	// would retain an explicit Everyone or other-user grant from an older folder.
	if err = exec.Command(tool, path, "/reset", "/T").Run(); err != nil {
		return err
	}
	return exec.Command(tool, path, "/inheritance:r", "/grant:r", "*"+current.Uid+":(OI)(CI)F").Run()
}
