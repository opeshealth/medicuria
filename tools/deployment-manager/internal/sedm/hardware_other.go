//go:build !linux

package sedm

func systemDiskBytes() uint64 { return 0 }
