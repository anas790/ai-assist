# Embedded Python Runtime

This folder is reserved for the standalone Python runtime that will be bundled
with the Electron application during packaging. During development you can rely
on the system `python3`, but for distribution you should place a relocatable
Python build here, for example using `python-build-standalone` or `pyoxidizer`.

Recommended layout:

```
python/
  ├─ bin/python3
  ├─ lib/
  └─ pyvenv.cfg
```

Update `main.js` if you change the relative path to the interpreter. Electron
will copy this directory into `Contents/Resources/python` inside the final
macOS `.app` bundle and use it to launch Django offline.
