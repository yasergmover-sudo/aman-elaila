import sys, zipfile, shutil
apk = sys.argv[1]
tmp = apk + ".tmp"
with zipfile.ZipFile(apk) as zin, zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
    for it in zin.infolist():
        name = it.filename
        data = zin.read(name)
        if name.startswith("jni/"):
            parts = name.split("/")
            if len(parts) == 3 and parts[2].endswith(".so"):
                name = "lib/" + parts[1] + "/" + parts[2]
            else:
                continue
        zi = zipfile.ZipInfo(name, date_time=it.date_time)
        zi.compress_type = zipfile.ZIP_DEFLATED
        zi.external_attr = it.external_attr
        zout.writestr(zi, data)
shutil.move(tmp, apk)
