# Historical records and original artifacts

The name change introduced a fresh-install baseline. Earlier test runs describe the application, package names, database and files that existed at the time. To review those runs use the original bytes. Historical output containing the retired name is shown as a redacted transcription with the marker `former-product`. Historical indexes and source references use the current spelling for lookup. The recorded results and signatures apply to the original bytes only. Current release evidence requires a new run.

[Original commit](https://github.com/Opesware-Technologies/medicuria/tree/11241f10992839f1f66f000cc2ab0034a50d441f) · [Archive index](archived-brand-records.json)

Each entry lists its original Git blob ID and SHA-256 digest. The screenshot notices link to the original captures. The initial seed archive can be checked offline in a full clone with `python tools/verify_initial_manifest.py`. A shallow clone can fetch the original objects with `git fetch --no-tags origin 11241f10992839f1f66f000cc2ab0034a50d441f`. To export an original independent of shell encoding, substitute its blob ID and destination in the following command.

```sh
python -c "import pathlib,subprocess,sys; pathlib.Path(sys.argv[2]).write_bytes(subprocess.check_output(['git','cat-file','blob',sys.argv[1]]))" BLOB_ID destination
```
