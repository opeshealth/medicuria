//go:build linux

package sedm

import "syscall"

// systemDiskBytes is the capacity of the filesystem that will hold cluster and database data.
func systemDiskBytes() uint64 {
	for _, path := range []string{"/var/lib", "/"} {
		var stat syscall.Statfs_t
		if syscall.Statfs(path, &stat) == nil {
			return stat.Blocks * uint64(stat.Bsize)
		}
	}
	return 0
}
