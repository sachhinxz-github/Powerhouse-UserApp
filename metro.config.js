// Learn more: https://docs.expo.dev/guides/customizing-metro/
const fs = require('fs');
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

/**
 * OneDrive "Files On-Demand" fix.
 *
 * This project lives in OneDrive. Once OneDrive syncs a file it becomes a
 * cloud placeholder (a Windows reparse point), and Node's readdir reports it
 * as a *symlink* whose link cannot be read (readlink -> EINVAL). Metro's file
 * crawler then crashes ("Failed to construct transformer ... readlink"), so a
 * freshly started dev server cannot bundle the app at all.
 *
 * Here, an entry that claims to be a symlink but cannot be read as one is
 * reported as what it really is (file or directory, via stat). Genuine
 * symlinks are untouched. Harmless outside OneDrive.
 */
function patchOneDrivePlaceholders() {
  const Dirent = fs.Dirent;
  if (!Dirent || Dirent.prototype.__oneDrivePatched) return;
  const original = {
    isSymbolicLink: Dirent.prototype.isSymbolicLink,
    isFile: Dirent.prototype.isFile,
    isDirectory: Dirent.prototype.isDirectory,
  };
  const realStat = dirent => {
    if (!original.isSymbolicLink.call(dirent)) return null;
    const dir = dirent.parentPath ?? dirent.path;
    if (!dir) return null;
    const full = path.join(dir, dirent.name);
    try {
      fs.readlinkSync(full);
      return null; // a genuine symlink
    } catch (error) {
      if (error.code !== 'EINVAL' && error.code !== 'UNKNOWN') return null;
      try {
        return fs.statSync(full);
      } catch {
        return null;
      }
    }
  };
  Dirent.prototype.isSymbolicLink = function () {
    return realStat(this) ? false : original.isSymbolicLink.call(this);
  };
  Dirent.prototype.isFile = function () {
    const stat = realStat(this);
    return stat ? stat.isFile() : original.isFile.call(this);
  };
  Dirent.prototype.isDirectory = function () {
    const stat = realStat(this);
    return stat ? stat.isDirectory() : original.isDirectory.call(this);
  };
  Dirent.prototype.__oneDrivePatched = true;
}

if (process.platform === 'win32') patchOneDrivePlaceholders();

module.exports = getDefaultConfig(__dirname);
