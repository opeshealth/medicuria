//go:build !linux

// Disk size on systems other than Linux: not measured, so zero. The real reading is in hardware_linux.go.

package sedm

func systemDiskBytes() uint64 { return 0 }
