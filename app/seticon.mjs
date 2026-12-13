import fs from 'fs'
import * as ResEdit from 'resedit'
import * as PE from 'pe-library'
const exePath = process.argv[2]
const exe = PE.NtExecutable.from(fs.readFileSync(exePath))
const res = PE.NtExecutableResource.from(exe)
const ico = ResEdit.Data.IconFile.from(fs.readFileSync('/home/claude/qbusty-app/build/icon.ico'))
const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries)
const id = groups.length ? groups[0].id : 1
const lang = groups.length ? groups[0].lang : 1033
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, ico.icons.map(i => i.data))
const vi = ResEdit.Resource.VersionInfo.fromEntries(res.entries)[0]
if (vi) {
  vi.setStringValues({ lang: 1033, codepage: 1200 }, { ProductName: 'Project Qbusty', FileDescription: 'Project Qbusty', CompanyName: 'tesco_334', LegalCopyright: 'tesco_334', OriginalFilename: 'Project Qbusty.exe', InternalName: 'Project Qbusty' })
  vi.setFileVersion(1, 0, 0, 0); vi.setProductVersion(1, 0, 0, 0)
  vi.outputToResourceEntries(res.entries)
}
res.outputResource(exe)
fs.writeFileSync(exePath, Buffer.from(exe.generate()))
console.log('icon + version info set on', exePath, '(icon group', id + ')')
