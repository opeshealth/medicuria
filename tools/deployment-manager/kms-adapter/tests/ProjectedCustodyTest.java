package org.medicuria.sedm.kms;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.attribute.PosixFilePermissions;

/** Linux root-owned projected-volume custody policy test, absent from adapter JAR. */
public final class ProjectedCustodyTest {
    private static void refused(Path path, Path root) throws Exception {
        try { TransitKmsProvider.custodiedFile(path, 64, root); }
        catch (SecurityException expected) { return; }
        throw new AssertionError("unsafe projected credential accepted");
    }
    public static void main(String[] args) throws Exception {
        Path base = Files.createTempDirectory("sedm-projected-");
        Path root = Files.createDirectory(base.resolve("mount"));
        Path first = Files.createDirectory(root.resolve("..first"));
        Path payload = first.resolve("token");
        Files.writeString(payload, "synthetic-token-one");
        Files.setPosixFilePermissions(payload, PosixFilePermissions.fromString("r--r-----"));
        Files.createSymbolicLink(root.resolve("..data"), first.getFileName());
        Path reference = root.resolve("token");
        Files.createSymbolicLink(reference, Path.of("..data/token"));
        if (!new String(TransitKmsProvider.custodiedFile(reference, 64, root)).equals("synthetic-token-one")) throw new AssertionError();
        Path second = Files.createDirectory(root.resolve("..second"));
        Files.writeString(second.resolve("token"), "synthetic-token-two");
        Files.setPosixFilePermissions(second.resolve("token"), PosixFilePermissions.fromString("r--r-----"));
        Files.createSymbolicLink(root.resolve("..next"), second.getFileName());
        Files.move(root.resolve("..next"), root.resolve("..data"), StandardCopyOption.ATOMIC_MOVE, StandardCopyOption.REPLACE_EXISTING);
        if (!new String(TransitKmsProvider.custodiedFile(reference, 64, root)).equals("synthetic-token-two")) throw new AssertionError("rotation not observed");
        Files.setPosixFilePermissions(second.resolve("token"), PosixFilePermissions.fromString("r--r--r--")); refused(reference, root);
        Files.setPosixFilePermissions(second.resolve("token"), PosixFilePermissions.fromString("r--rw----")); refused(reference, root);
        Path outside = Files.writeString(base.resolve("outside"), "synthetic-outside");
        Files.setPosixFilePermissions(outside, PosixFilePermissions.fromString("r--------"));
        Files.createSymbolicLink(root.resolve("escape"), outside); refused(root.resolve("escape"), root);
        System.out.println("{\"projectedCredentialPolicy\":\"passed\",\"atomicTokenRotation\":\"passed\",\"productionAccepted\":false}");
    }
}
