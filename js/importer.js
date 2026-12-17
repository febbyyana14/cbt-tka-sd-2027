/**
 * importer.js — Parser, Validator, Ekstraktor Gambar (.docx & .xlsx via Mammoth + JSZip)
 * & Generator Template Word (.docx) / Excel (.xlsx) untuk Soal TKA (termasuk gambar pada pertanyaan & opsi A-D).
 */
window.FileImporter = (function () {
  function extOf(filename) {
    return String(filename || '').split('.').pop().toLowerCase();
  }

  function normalizeDriveUrl(val) {
    var s = String(val || '').trim();
    if (!s) return '';
    var m1 = s.match(/\/file\/d\/([A-Za-z0-9_-]{20,})/);
    if (m1) return 'https://drive.google.com/thumbnail?id=' + m1[1] + '&sz=w1200';
    var m2 = s.match(/[?&]id=([A-Za-z0-9_-]{20,})/);
    if (m2 && s.indexOf('thumbnail') === -1) return 'https://drive.google.com/thumbnail?id=' + m2[1] + '&sz=w1200';
    return s;
  }

  function cleanMultilineText(val) {
    return String(val === undefined || val === null ? '' : val)
      .replace(/\r\n/g, '\n')
      .replace(/\r/g, '\n')
      .split('\n')
      .map(function (line) { return line.replace(/[ \t]+$/g, ''); })
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function cleanOptionText(val, letter) {
    var s = cleanMultilineText(val).replace(/\n+/g, ' ');
    if (letter) {
      var re = new RegExp('^' + letter + '[\\.\\)\\:]\\s+', 'i');
      s = s.replace(re, '');
    }
    return s.trim();
  }

  function normalizeTipeSoal(raw) {
    var s = String(raw || 'PG').trim().toUpperCase();
    if (/KATEGORI|PGK_?KAT|TABEL|PERNYATAAN|SESUAI|BS_?TABEL|MAJEMUK/.test(s)) return 'PGK_Kategori';
    if (s.indexOf('KOMPLEKS') > -1 || s === 'MCMA' || s.indexOf('MULTI') > -1) return 'PG_Kompleks';
    if (s.indexOf('BENAR') > -1 || s === 'BS' || s === 'B/S') return 'Benar_Salah';
    if (s.indexOf('ISIAN') > -1 || s.indexOf('SINGKAT') > -1) return 'Isian_Singkat';
    return 'PG';
  }

  function resolveEffectiveTipe(rawTipe, kRaw) {
    var t = normalizeTipeSoal(rawTipe);
    var kStr = String(kRaw || '').trim();
    if ((t === 'Benar_Salah' || t === 'PG') && /[,;|]/.test(kStr) && /(BENAR|SALAH|SESUAI|TIDAK|\bB\b|\bS\b|\bTS\b)/i.test(kStr)) {
      if (t === 'Benar_Salah' || /(BENAR|SALAH|SESUAI|TIDAK|\bS\b|\bTS\b)/i.test(kStr)) {
        return 'PGK_Kategori';
      }
    }
    return t;
  }

  function normalizeKunciSoal(raw, tipe) {
    var s = cleanMultilineText(raw);
    if (!s) return '';
    if (tipe === 'Isian_Singkat') return s;
    if (tipe === 'PGK_Kategori') {
      var useSesuai = /(SESUAI|TIDAK|\bTS\b)/i.test(s);
      var rawParts = /[,;\n|]/.test(s)
        ? s.split(/[,;\n|]+/)
        : s.split(/\s+/);
      var outKat = [];
      rawParts.forEach(function (part) {
        var up = String(part || '').trim().toUpperCase().replace(/\s+/g, ' ');
        if (!up) return;
        if (useSesuai) {
          if (up.indexOf('TIDAK') > -1 || up === 'TS' || up === 'T' || up === '0') outKat.push('Tidak Sesuai');
          else if (up.indexOf('SESUAI') > -1 || up === 'S' || up === 'YA' || up === '1') outKat.push('Sesuai');
          else outKat.push(String(part).trim());
        } else {
          if (up === 'B' || up === 'BENAR' || up === 'TRUE' || up === 'YA' || up === '1') outKat.push('B');
          else if (up === 'S' || up === 'SALAH' || up === 'FALSE' || up === 'TIDAK' || up === '0') outKat.push('S');
          else outKat.push(up);
        }
      });
      return outKat.join(',');
    }
    var up = s.toUpperCase();
    if (tipe === 'Benar_Salah') {
      if (up === 'BENAR' || up === 'TRUE' || up === 'YA') return 'A';
      if (up === 'SALAH' || up === 'FALSE' || up === 'TIDAK') return 'B';
      return up.replace(/[^A-Z]/g, '').slice(0, 1);
    }
    if (tipe === 'PG_Kompleks') {
      var seen = {};
      var tokens = up.split(/[,;\s\/]+/).map(function (t) {
        return t.replace(/[^A-D]/g, '');
      }).filter(function (t) {
        if (!t || seen[t]) return false;
        seen[t] = true;
        return true;
      }).sort();
      return tokens.join(',');
    }
    return up.replace(/[^A-D]/g, '').slice(0, 1);
  }

  function validateSoalRow(row, idx) {
    var errs = [];
    var hasImg = !!(
      String(row.url_gambar_drive || '').trim() ||
      String(row._imageBase64 || '').trim() ||
      String(row.gambar_opsi_a || '').trim() || String(row._imgOptA || '').trim() ||
      String(row.gambar_opsi_b || '').trim() || String(row._imgOptB || '').trim()
    );
    var tipe = normalizeTipeSoal(row.tipe_soal);
    row.tipe_soal = tipe;

    if (tipe === 'Benar_Salah') {
      if (!String(row.opsi_a || '').trim() && !row.gambar_opsi_a && !row._imgOptA) row.opsi_a = 'Benar';
      if (!String(row.opsi_b || '').trim() && !row.gambar_opsi_b && !row._imgOptB) row.opsi_b = 'Salah';
    }

    row.kunci_jawaban = normalizeKunciSoal(row.kunci_jawaban, tipe);

    if (!String(row.pertanyaan_html || '').trim() && !hasImg) errs.push('Pertanyaan / gambar kosong');
    if (!String(row.kunci_jawaban || '').trim()) errs.push('Kunci jawaban kosong');
    if (['Bahasa Indonesia', 'Matematika'].indexOf(row.mapel) === -1) {
      errs.push('Mapel harus Bahasa Indonesia atau Matematika');
    }

    function hasOpt(ltr) {
      var lo = ltr.toLowerCase();
      var up = ltr.toUpperCase();
      return !!(
        String(row['opsi_' + lo] || '').trim() ||
        String(row['gambar_opsi_' + lo] || '').trim() ||
        String(row['_imgOpt' + up] || '').trim()
      );
    }

    if (tipe === 'PG') {
      if (!hasOpt('A') || !hasOpt('B')) errs.push('Minimal opsi A dan B (teks atau gambar) harus terisi');
      if (row.kunci_jawaban && ['A', 'B', 'C', 'D'].indexOf(row.kunci_jawaban) === -1) {
        errs.push('Kunci PG harus A, B, C, atau D');
      } else if (row.kunci_jawaban && !hasOpt(row.kunci_jawaban)) {
        errs.push('Opsi ' + row.kunci_jawaban + ' kosong (tanpa teks & gambar) tetapi dipilih sebagai kunci');
      }
    } else if (tipe === 'PG_Kompleks') {
      if (!hasOpt('A') || !hasOpt('B')) errs.push('Minimal opsi A dan B (teks atau gambar) harus terisi');
      var ks = String(row.kunci_jawaban || '').split(',').filter(Boolean);
      if (row.kunci_jawaban && !ks.length) {
        errs.push('Format kunci PG Kompleks harus huruf A–D dipisah koma (mis. A,C)');
      } else {
        ks.forEach(function (k) {
          if (!hasOpt(k)) errs.push('Opsi ' + k + ' kosong tetapi tercantum di kunci');
        });
      }
    } else if (tipe === 'PGK_Kategori') {
      var stLetters = ['A', 'B', 'C', 'D'].filter(hasOpt);
      if (stLetters.length < 2) errs.push('PGK Kategori minimal memiliki 2 pernyataan (Opsi A dan B)');
      var ksKat = String(row.kunci_jawaban || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      var invalidKat = ksKat.some(function (tok) {
        return ['B', 'S', 'Sesuai', 'Tidak Sesuai'].indexOf(tok) === -1;
      });
      if (row.kunci_jawaban && invalidKat) {
        errs.push('Kunci PGK Kategori harus berisi B/S (atau Sesuai/Tidak Sesuai) dipisah koma');
      } else if (row.kunci_jawaban && ksKat.length !== stLetters.length) {
        errs.push('Jumlah kunci PGK Kategori (' + ksKat.length + ') harus sama dengan jumlah pernyataan (' + stLetters.length + ')');
      }
    } else if (tipe === 'Benar_Salah') {
      if (row.kunci_jawaban && row.kunci_jawaban !== 'A' && row.kunci_jawaban !== 'B') {
        errs.push('Kunci Benar/Salah harus A (Benar) atau B (Salah)');
      }
    }

    return {
      rowNum: idx + 1,
      valid: errs.length === 0,
      errors: errs,
      data: row
    };
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Gagal membaca file ' + file.name)); };
      reader.readAsDataURL(file);
    });
  }

  function pickMainSheetName(wb) {
    var names = wb.SheetNames || [];
    for (var i = 0; i < names.length; i++) {
      if (!/panduan|petunjuk|guide/i.test(names[i])) return names[i];
    }
    return names[0];
  }

  // ============================================
  // UTILITAS KOMPRESI & EKSTRAKSI ZIP / XML (.XLSX + .DOCX)
  // ============================================
  function getZipFileCI(zip, path) {
    if (!zip || !path) return null;
    var exact = zip.file(path);
    if (exact) return exact;
    var targetLow = String(path).toLowerCase();
    var match = null;
    zip.forEach(function (relPath, fileObj) {
      if (!match && relPath.toLowerCase() === targetLow) match = fileObj;
    });
    return match;
  }

  function resolveZipPath(ownerXmlPath, relTarget) {
    var target = String(relTarget || '').trim();
    if (!target) return '';
    if (target.charAt(0) === '/') return target.replace(/^\/+/, '');
    var parts = String(ownerXmlPath || '').split('/');
    parts.pop();
    target.split('/').forEach(function (seg) {
      if (!seg || seg === '.') return;
      if (seg === '..') { if (parts.length) parts.pop(); }
      else parts.push(seg);
    });
    return parts.join('/');
  }

  function parseXmlDoc(xmlStr) {
    return new DOMParser().parseFromString(xmlStr, 'application/xml');
  }

  function findFirstLocal(parent, localName) {
    if (!parent) return null;
    var all = parent.getElementsByTagName('*');
    for (var i = 0; i < all.length; i++) {
      if (all[i].localName === localName) return all[i];
    }
    return null;
  }

  function hasAncestorLocal(el, localName) {
    var p = el && el.parentNode;
    while (p) {
      if (p.localName === localName) return true;
      p = p.parentNode;
    }
    return false;
  }

  function readXmlInt(parent, localName, defVal) {
    var el = findFirstLocal(parent, localName);
    if (!el) return defVal;
    var n = Number(String(el.textContent || '').trim());
    return isNaN(n) ? defVal : n;
  }

  async function readRelsMap(zip, ownerXmlPath) {
    var dir = ownerXmlPath.split('/');
    var file = dir.pop();
    var relsPath = (dir.length ? dir.join('/') + '/' : '') + '_rels/' + file + '.rels';
    var entry = getZipFileCI(zip, relsPath);
    if (!entry) return { map: {}, list: [] };
    var xml = await entry.async('string');
    var doc = parseXmlDoc(xml);
    var rels = doc.getElementsByTagName('*');
    var map = {};
    var list = [];
    for (var i = 0; i < rels.length; i++) {
      if (rels[i].localName !== 'Relationship') continue;
      var id = rels[i].getAttribute('Id') || '';
      var type = rels[i].getAttribute('Type') || '';
      var target = rels[i].getAttribute('Target') || '';
      var resolved = resolveZipPath(ownerXmlPath, target);
      if (id) map[id] = { target: resolved, type: type };
      list.push({ id: id, target: resolved, type: type });
    }
    return { map: map, list: list };
  }

  function mimeFromMediaPath(path) {
    var ext = extOf(path);
    if (ext === 'png') return 'image/png';
    if (ext === 'gif') return 'image/gif';
    if (ext === 'webp') return 'image/webp';
    if (ext === 'bmp') return 'image/bmp';
    if (ext === 'svg') return 'image/svg+xml';
    return 'image/jpeg';
  }

  function compressDataUrlIfNeeded(dataUrl, mimeType, filename) {
    return new Promise(function (resolve) {
      var img = new Image();
      img.onerror = function () {
        resolve({ base64: dataUrl, mimeType: mimeType, filename: filename });
      };
      img.onload = function () {
        var maxW = 1200;
        var maxH = 2200;
        if (img.width <= maxW && img.height <= maxH && dataUrl.length <= 320000) {
          resolve({ base64: dataUrl, mimeType: mimeType, filename: filename });
          return;
        }
        var scale = Math.min(1, maxW / img.width, maxH / img.height);
        var canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        var outMime = (mimeType === 'image/png' && dataUrl.length < 850000) ? 'image/png' : 'image/jpeg';
        resolve({
          base64: canvas.toDataURL(outMime, 0.86),
          mimeType: outMime,
          filename: filename.replace(/\.[^.]+$/, '') + (outMime === 'image/png' ? '.png' : '.jpg')
        });
      };
      img.src = dataUrl;
    });
  }

  async function loadZipMediaImage(zip, mediaPath, cache) {
    if (!mediaPath) return null;
    if (cache[mediaPath]) return cache[mediaPath];
    var f = getZipFileCI(zip, mediaPath);
    if (!f) return null;
    var b64 = await f.async('base64');
    var mime = mimeFromMediaPath(mediaPath);
    var fname = mediaPath.split('/').pop() || ('excel_img_' + Date.now() + '.png');
    var res = await compressDataUrlIfNeeded('data:' + mime + ';base64,' + b64, mime, fname);
    cache[mediaPath] = res;
    return res;
  }

  async function extractXlsxImagesByCell(arrayBuffer, targetSheetName, sheet, headerRow0) {
    var result = {}; // key: "row0:col0" -> [{ base64, mimeType, filename }]
    if (!window.JSZip) return result;
    var zip;
    try {
      zip = await window.JSZip.loadAsync(arrayBuffer);
    } catch (e) {
      return result;
    }

    var wbEntry = getZipFileCI(zip, 'xl/workbook.xml');
    if (!wbEntry) return result;
    var wbDoc = parseXmlDoc(await wbEntry.async('string'));
    var wbRels = await readRelsMap(zip, 'xl/workbook.xml');

    var sheetPath = 'xl/worksheets/sheet1.xml';
    var wbNodes = wbDoc.getElementsByTagName('*');
    for (var s = 0; s < wbNodes.length; s++) {
      if (wbNodes[s].localName === 'sheet' && wbNodes[s].getAttribute('name') === targetSheetName) {
        var rId = wbNodes[s].getAttribute('r:id') ||
                  wbNodes[s].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || '';
        if (rId && wbRels.map[rId]) sheetPath = wbRels.map[rId].target;
        break;
      }
    }

    var mediaCache = {};
    function pushCellImg(r0, c0, imgObj) {
      if (!imgObj || r0 < 0 || c0 < 0) return;
      var k = r0 + ':' + c0;
      if (!result[k]) result[k] = [];
      result[k].push(imgObj);
    }

    // 1. Jalur Drawing XML (Excel / Google Sheets / LibreOffice over cells)
    var sheetRels = await readRelsMap(zip, sheetPath);
    for (var ri = 0; ri < sheetRels.list.length; ri++) {
      var rel = sheetRels.list[ri];
      if (rel.type.indexOf('/drawing') === -1 && rel.target.indexOf('drawing') === -1) continue;
      var drEntry = getZipFileCI(zip, rel.target);
      if (!drEntry) continue;
      var drDoc = parseXmlDoc(await drEntry.async('string'));
      var drRels = await readRelsMap(zip, rel.target);
      var anchors = drDoc.getElementsByTagName('*');
      for (var ai = 0; ai < anchors.length; ai++) {
        var ln = anchors[ai].localName;
        if (ln !== 'twoCellAnchor' && ln !== 'oneCellAnchor') continue;
        if (hasAncestorLocal(anchors[ai], 'Fallback')) continue;
        var fromEl = findFirstLocal(anchors[ai], 'from');
        if (!fromEl) continue;
        var fromCol = readXmlInt(fromEl, 'col', -1);
        var fromRow = readXmlInt(fromEl, 'row', -1);
        var fromColOff = readXmlInt(fromEl, 'colOff', 0);
        var fromRowOff = readXmlInt(fromEl, 'rowOff', 0);
        var toEl = findFirstLocal(anchors[ai], 'to');
        var toCol = toEl ? readXmlInt(toEl, 'col', fromCol) : fromCol;
        var toRow = toEl ? readXmlInt(toEl, 'row', fromRow) : fromRow;
        var effRow = fromRow;
        if (fromRow === headerRow0 && toRow > headerRow0) effRow = headerRow0 + 1;
        else if (toRow > fromRow && fromRowOff > 100000) effRow = fromRow + 1;
        var effCol = (toCol > fromCol && fromColOff > 120000) ? (fromCol + 1) : fromCol;

        var blip = findFirstLocal(anchors[ai], 'blip');
        if (!blip) continue;
        var embedId = blip.getAttribute('r:embed') ||
                      blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') || '';
        if (!embedId || !drRels.map[embedId]) continue;
        var imgLoaded = await loadZipMediaImage(zip, drRels.map[embedId].target, mediaCache);
        pushCellImg(effRow, effCol, imgLoaded);
      }
    }

    // 2. Jalur RichData "Place in Cell" (Microsoft Excel 365 modern)
    var richRelPath = 'xl/richData/richValueRel.xml';
    var richValPath = 'xl/richData/rdrichvalue.xml';
    var metaPath = 'xl/metadata.xml';
    var sheetEntry = getZipFileCI(zip, sheetPath);
    if (sheetEntry && getZipFileCI(zip, richRelPath) && getZipFileCI(zip, richValPath) && getZipFileCI(zip, metaPath)) {
      try {
        var richRels = await readRelsMap(zip, richRelPath);
        var richRelDoc = parseXmlDoc(await getZipFileCI(zip, richRelPath).async('string'));
        var relTargets = [];
        var rEls = richRelDoc.getElementsByTagName('*');
        for (var rri = 0; rri < rEls.length; rri++) {
          if (rEls[rri].localName === 'rel') {
            var rid = rEls[rri].getAttribute('r:id') ||
                      rEls[rri].getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || '';
            relTargets.push(rid && richRels.map[rid] ? richRels.map[rid].target : '');
          }
        }

        var rvDoc = parseXmlDoc(await getZipFileCI(zip, richValPath).async('string'));
        var rvToMedia = [];
        var rvNodes = rvDoc.getElementsByTagName('*');
        for (var rvi = 0; rvi < rvNodes.length; rvi++) {
          if (rvNodes[rvi].localName === 'rv') {
            var vEl = findFirstLocal(rvNodes[rvi], 'v');
            var relIdx = vEl ? Number(vEl.textContent) : -1;
            rvToMedia.push(relIdx >= 0 && relTargets[relIdx] ? relTargets[relIdx] : '');
          }
        }

        var metaDoc = parseXmlDoc(await getZipFileCI(zip, metaPath).async('string'));
        var vmToRv = [];
        var valMeta = findFirstLocal(metaDoc.documentElement, 'valueMetadata');
        if (valMeta) {
          var bkNodes = valMeta.getElementsByTagName('*');
          for (var bki = 0; bki < bkNodes.length; bki++) {
            if (bkNodes[bki].localName === 'bk') {
              var rc = findFirstLocal(bkNodes[bki], 'rc');
              vmToRv.push(rc ? Number(rc.getAttribute('v')) : -1);
            }
          }
        }

        var sheetDoc = parseXmlDoc(await sheetEntry.async('string'));
        var cells = sheetDoc.getElementsByTagName('*');
        for (var ci = 0; ci < cells.length; ci++) {
          if (cells[ci].localName !== 'c') continue;
          var vmAttr = cells[ci].getAttribute('vm');
          var refAttr = cells[ci].getAttribute('r');
          if (!vmAttr || !refAttr || !window.XLSX) continue;
          var vmIdx = Number(vmAttr) - 1;
          var rvIdx = vmToRv[vmIdx];
          var mPath = (rvIdx >= 0 && rvToMedia[rvIdx]) ? rvToMedia[rvIdx] : '';
          if (!mPath) continue;
          var pos = window.XLSX.utils.decode_cell(refAttr);
          var richImg = await loadZipMediaImage(zip, mPath, mediaCache);
          pushCellImg(pos.r, pos.c, richImg);
        }
      } catch (e) {}
    }

    // 3. Jalur WPS Office (=DISPIMG("ID_...", 1) + xl/cellimages.xml)
    var wpsXml = getZipFileCI(zip, 'xl/cellimages.xml');
    if (wpsXml && sheet) {
      try {
        var wpsRels = await readRelsMap(zip, 'xl/cellimages.xml');
        var wpsDoc = parseXmlDoc(await wpsXml.async('string'));
        var idToMedia = {};
        var pics = wpsDoc.getElementsByTagName('*');
        for (var pi = 0; pi < pics.length; pi++) {
          if (pics[pi].localName !== 'pic') continue;
          var cNvPr = findFirstLocal(pics[pi], 'cNvPr');
          var imgId = cNvPr ? (cNvPr.getAttribute('name') || '') : '';
          var wBlip = findFirstLocal(pics[pi], 'blip');
          var wEmbed = wBlip ? (wBlip.getAttribute('r:embed') || wBlip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') || '') : '';
          if (imgId && wEmbed && wpsRels.map[wEmbed]) {
            idToMedia[imgId] = wpsRels.map[wEmbed].target;
          }
        }
        for (var addr in sheet) {
          if (!Object.prototype.hasOwnProperty.call(sheet, addr) || addr.charAt(0) === '!') continue;
          var cellObj = sheet[addr];
          var formulaOrVal = String((cellObj && (cellObj.f || cellObj.v)) || '');
          var dispM = formulaOrVal.match(/DISPIMG\s*\(\s*"([^"]+)"/i);
          if (dispM && idToMedia[dispM[1]] && window.XLSX) {
            var cPos = window.XLSX.utils.decode_cell(addr);
            var wImg = await loadZipMediaImage(zip, idToMedia[dispM[1]], mediaCache);
            pushCellImg(cPos.r, cPos.c, wImg);
          }
        }
      } catch (e) {}
    }

    return result;
  }

  function classifyHeaderSlot(headerName) {
    var h = String(headerName || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (!h) return '';
    if (h.indexOf('gambar_opsi_a') > -1) return 'imgA';
    if (h.indexOf('gambar_opsi_b') > -1) return 'imgB';
    if (h.indexOf('gambar_opsi_c') > -1) return 'imgC';
    if (h.indexOf('gambar_opsi_d') > -1) return 'imgD';
    if (/^(opsi|pilihan)_a($|_)/.test(h) || h === 'a') return 'optA';
    if (/^(opsi|pilihan)_b($|_)/.test(h) || h === 'b') return 'optB';
    if (/^(opsi|pilihan)_c($|_)/.test(h) || h === 'c') return 'optC';
    if (/^(opsi|pilihan)_d($|_)/.test(h) || h === 'd') return 'optD';
    if (/^(gambar_soal|gambar|link_gambar|link_gambar_opsional|url_gambar_drive|pertanyaan|pertanyaan_html|soal)($|_)/.test(h)) {
      return 'soal';
    }
    return '';
  }

  function mapDocxHeaderKey(raw) {
    var h = String(raw || '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    if (/^(no|nomor)$/.test(h)) return 'no';
    if (h.indexOf('tipe') > -1 || h === 'jenis') return 'tipe';
    if (h.indexOf('topik') > -1 || h.indexOf('materi') > -1 || h === 'kd') return 'topik';
    if (h.indexOf('sulit') > -1 || h === 'level') return 'kesulitan';
    if (h.indexOf('gambar_opsi_a') > -1) return 'imgA';
    if (h.indexOf('gambar_opsi_b') > -1) return 'imgB';
    if (h.indexOf('gambar_opsi_c') > -1) return 'imgC';
    if (h.indexOf('gambar_opsi_d') > -1) return 'imgD';
    if (h.indexOf('tanya') > -1 || /^soal($|_)/.test(h)) return 'pertanyaan';
    if (/^(opsi|pilihan)_a($|_)/.test(h) || h === 'a') return 'optA';
    if (/^(opsi|pilihan)_b($|_)/.test(h) || h === 'b') return 'optB';
    if (/^(opsi|pilihan)_c($|_)/.test(h) || h === 'c') return 'optC';
    if (/^(opsi|pilihan)_d($|_)/.test(h) || h === 'd') return 'optD';
    if (h.indexOf('gambar') > -1 && h.indexOf('opsi') === -1) return 'gambar_soal';
    if (h.indexOf('kunci') > -1 || h === 'jawaban') return 'kunci';
    if (h.indexOf('bobot') > -1 || h.indexOf('skor') > -1) return 'bobot';
    if (h.indexOf('bahas') > -1 || h.indexOf('penjelasan') > -1) return 'pembahasan';
    return '';
  }

  function extractDocxCellContent(cellEl, docxImages) {
    var clone = cellEl.cloneNode(true);
    var firstImg = null;
    clone.querySelectorAll('img').forEach(function (img) {
      var src = img.getAttribute('src') || '';
      var m = src.match(/IMG_TOKEN_(\d+)/);
      if (m && !firstImg && docxImages[Number(m[1])]) {
        firstImg = docxImages[Number(m[1])];
      }
      img.remove();
    });
    var lines = [];
    var blocks = clone.querySelectorAll('p, li, div');
    if (blocks.length) {
      blocks.forEach(function (el) {
        if (el.querySelector('p, li')) return;
        var t = cleanMultilineText(el.textContent || '');
        if (t) lines.push(t);
      });
    } else {
      var raw = cleanMultilineText(clone.textContent || '');
      if (raw) lines.push(raw);
    }
    return {
      text: cleanMultilineText(lines.join('\n')),
      image: firstImg
    };
  }

  // ============================================
  // PARSER WORD (.DOCX): TABEL BERGAMBAR & BERNOMOR
  // ============================================
  async function parseDocxSoalFile(file, defaultMapel, defaultKategori) {
    if (!window.mammoth) throw new Error('Pustaka Mammoth.js untuk membaca Word (.docx) belum siap.');
    var buf = await file.arrayBuffer();
    var docxImages = [];
    var options = {
      convertImage: window.mammoth.images.imgElement(function (image) {
        return image.read('base64').then(function (b64) {
          var idx = docxImages.length;
          var mime = image.contentType || 'image/png';
          var ext = mime.split('/').pop().replace('jpeg', 'jpg') || 'png';
          return compressDataUrlIfNeeded('data:' + mime + ';base64,' + b64, mime, 'word_img_' + (idx + 1) + '.' + ext)
            .then(function (comp) {
              docxImages[idx] = comp;
              return { src: 'IMG_TOKEN_' + idx };
            });
        });
      })
    };

    var res = await window.mammoth.convertToHtml({ arrayBuffer: buf }, options);
    var container = document.createElement('div');
    container.innerHTML = res.value || '';

    var rawRows = [];

    // 1. Cek format Tabel Word (.docx) terlebih dahulu
    var tables = container.querySelectorAll('table');
    tables.forEach(function (tbl) {
      var trs = Array.from(tbl.querySelectorAll('tr'));
      if (trs.length < 2) return;
      var hdrCells = Array.from(trs[0].querySelectorAll('th, td'));
      var colKeys = hdrCells.map(function (c) { return mapDocxHeaderKey(c.textContent); });
      var hasPertanyaanCol = colKeys.indexOf('pertanyaan') > -1;
      var hasKunciCol = colKeys.indexOf('kunci') > -1;
      if (!hasPertanyaanCol && !hasKunciCol) return;

      for (var ri = 1; ri < trs.length; ri++) {
        var tds = Array.from(trs[ri].querySelectorAll('td, th'));
        var cells = {};
        for (var ci = 0; ci < colKeys.length; ci++) {
          var key = colKeys[ci];
          if (!key || !tds[ci]) continue;
          cells[key] = extractDocxCellContent(tds[ci], docxImages);
        }

        var kRaw = cells.kunci ? cells.kunci.text : '';
        var tipe = resolveEffectiveTipe(cells.tipe ? cells.tipe.text : 'PG', kRaw);
        var qObj = cells.pertanyaan || { text: '', image: null };
        var gSoalObj = (cells.gambar_soal && cells.gambar_soal.image) ? cells.gambar_soal.image : qObj.image;
        var optAObj = cells.optA || { text: '', image: null };
        var optBObj = cells.optB || { text: '', image: null };
        var optCObj = cells.optC || { text: '', image: null };
        var optDObj = cells.optD || { text: '', image: null };
        var imgAObj = (cells.imgA && cells.imgA.image) ? cells.imgA.image : optAObj.image;
        var imgBObj = (cells.imgB && cells.imgB.image) ? cells.imgB.image : optBObj.image;
        var imgCObj = (cells.imgC && cells.imgC.image) ? cells.imgC.image : optCObj.image;
        var imgDObj = (cells.imgD && cells.imgD.image) ? cells.imgD.image : optDObj.image;

        if (!qObj.text && !gSoalObj && !optAObj.text && !imgAObj && !kRaw) continue;
        // Abaikan baris contoh jika user mengisi di bawah? Biarkan masuk pratinjau agar user bisa hapus atau cek

        var oA = cleanOptionText(optAObj.text, 'A');
        var oB = cleanOptionText(optBObj.text, 'B');
        var oC = cleanOptionText(optCObj.text, 'C');
        var oD = cleanOptionText(optDObj.text, 'D');
        if (tipe === 'Benar_Salah') {
          if (!oA && !imgAObj) oA = 'Benar';
          if (!oB && !imgBObj) oB = 'Salah';
        }

        rawRows.push({
          mapel: defaultMapel || 'Bahasa Indonesia',
          kategori_paket: defaultKategori || 'Umum',
          topik_kd: (cells.topik && cells.topik.text) ? cells.topik.text : 'Umum',
          tingkat_kesulitan: (cells.kesulitan && cells.kesulitan.text) ? cells.kesulitan.text : 'Sedang',
          tipe_soal: tipe,
          pertanyaan_html: qObj.text || ((gSoalObj || imgAObj) ? 'Perhatikan gambar berikut!' : ''),
          url_gambar_drive: '',
          _imageBase64: gSoalObj ? gSoalObj.base64 : '',
          _imageMime: gSoalObj ? gSoalObj.mimeType : '',
          _imageName: gSoalObj ? gSoalObj.filename : '',
          opsi_a: oA, opsi_b: oB, opsi_c: oC, opsi_d: oD,
          gambar_opsi_a: '', gambar_opsi_b: '', gambar_opsi_c: '', gambar_opsi_d: '',
          _imgOptA: imgAObj ? imgAObj.base64 : '', _imgOptAMime: imgAObj ? imgAObj.mimeType : '', _imgOptAName: imgAObj ? imgAObj.filename : '',
          _imgOptB: imgBObj ? imgBObj.base64 : '', _imgOptBMime: imgBObj ? imgBObj.mimeType : '', _imgOptBName: imgBObj ? imgBObj.filename : '',
          _imgOptC: imgCObj ? imgCObj.base64 : '', _imgOptCMime: imgCObj ? imgCObj.mimeType : '', _imgOptCName: imgCObj ? imgCObj.filename : '',
          _imgOptD: imgDObj ? imgDObj.base64 : '', _imgOptDMime: imgDObj ? imgDObj.mimeType : '', _imgOptDName: imgDObj ? imgDObj.filename : '',
          kunci_jawaban: normalizeKunciSoal(kRaw, tipe),
          bobot_skor: Math.max(1, Number((cells.bobot && cells.bobot.text) || 1) || 1),
          pembahasan: (cells.pembahasan && cells.pembahasan.text) ? cells.pembahasan.text : ''
        });
      }
    });

    // 2. Fallback: Format Naskah Word Bernomor (1. ... A. ... B. ... Kunci: ...)
    if (!rawRows.length) {
      var work = container.cloneNode(true);
      work.querySelectorAll('img').forEach(function (img) {
        var src = img.getAttribute('src') || '';
        img.parentNode.replaceChild(document.createTextNode('\n[[' + src + ']]\n'), img);
      });
      work.querySelectorAll('p, li, br, h1, h2, h3, h4, tr').forEach(function (el) {
        el.appendChild(document.createTextNode('\n'));
      });
      var fullTxt = String(work.textContent || '').replace(/\r/g, '\n');
      var blocks = fullTxt.split(/(?:^|\n)\s*(?=\d{1,3}[\.\)]\s+)/g).map(function (b) { return b.trim(); }).filter(Boolean);

      blocks.forEach(function (blk) {
        var mapelMatch = blk.match(/\[Mapel:\s*([^\]]+)\]/i);
        var tipeMatch = blk.match(/\[Tipe:\s*([^\]]+)\]/i);
        var topikMatch = blk.match(/\[Topik:\s*([^\]]+)\]/i);
        var katMatch = blk.match(/\[(?:Kategori|Paket|TryOut):\s*([^\]]+)\]/i);

        var stripped = blk
          .replace(/^\d{1,3}[\.\)]\s*/, '')
          .replace(/\[(?:Mapel|Tipe|Topik|Kategori|Paket|TryOut):[^\]]+\]/gi, '');
        var lines = stripped.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);

        var qLines = [];
        var qImg = null;
        var optTxt = { A: [], B: [], C: [], D: [] };
        var optImg = { A: null, B: null, C: null, D: null };
        var kunciRaw = '';
        var bahasLines = [];
        var sec = 'soal';

        lines.forEach(function (line) {
          var tokOnly = line.match(/^\[\[IMG_TOKEN_(\d+)\]\]$/);
          if (tokOnly) {
            var imgFound = docxImages[Number(tokOnly[1])] || null;
            if (imgFound) {
              if (sec === 'A' || sec === 'B' || sec === 'C' || sec === 'D') {
                if (!optImg[sec]) optImg[sec] = imgFound;
              } else if (!qImg) {
                qImg = imgFound;
              }
            }
            return;
          }

          var kMatch = line.match(/^(?:Kunci|Jawaban)(?:\s+Jawaban)?\s*[:\-]\s*(.*)$/i);
          if (kMatch) {
            sec = 'kunci';
            kunciRaw = kMatch[1].trim();
            return;
          }
          var bMatch = line.match(/^Pembahasan\s*[:\-]\s*(.*)$/i);
          if (bMatch) {
            sec = 'bahas';
            if (bMatch[1].trim()) bahasLines.push(bMatch[1].trim());
            return;
          }
          var oMatch = line.match(/^([A-D])[\.\)]\s*(.*)$/i);
          if (oMatch) {
            sec = oMatch[1].toUpperCase();
            var rest = oMatch[2].replace(/\[\[IMG_TOKEN_(\d+)\]\]/g, function (_, n) {
              if (!optImg[sec] && docxImages[Number(n)]) optImg[sec] = docxImages[Number(n)];
              return '';
            }).trim();
            if (rest) optTxt[sec].push(rest);
            return;
          }

          var cleanLn = line.replace(/\[\[IMG_TOKEN_(\d+)\]\]/g, function (_, n) {
            var im = docxImages[Number(n)];
            if (im) {
              if (sec === 'A' || sec === 'B' || sec === 'C' || sec === 'D') {
                if (!optImg[sec]) optImg[sec] = im;
              } else if (!qImg) {
                qImg = im;
              }
            }
            return '';
          }).trim();
          if (!cleanLn) return;

          if (sec === 'bahas') bahasLines.push(cleanLn);
          else if (sec === 'A' || sec === 'B' || sec === 'C' || sec === 'D') optTxt[sec].push(cleanLn);
          else qLines.push(cleanLn);
        });

        var qClean = cleanMultilineText(qLines.join('\n'));
        if (!qClean && !qImg && !optTxt.A.length && !optImg.A) return;
        var mapelRaw = mapelMatch ? mapelMatch[1].trim() : (defaultMapel || 'Bahasa Indonesia');
        var mapel = /matematika/i.test(mapelRaw) ? 'Matematika' : 'Bahasa Indonesia';
        var tipe = resolveEffectiveTipe(tipeMatch ? tipeMatch[1] : 'PG', kunciRaw);
        var oA = cleanOptionText(optTxt.A.join(' '), 'A');
        var oB = cleanOptionText(optTxt.B.join(' '), 'B');
        var oC = cleanOptionText(optTxt.C.join(' '), 'C');
        var oD = cleanOptionText(optTxt.D.join(' '), 'D');
        if (tipe === 'Benar_Salah') {
          if (!oA && !optImg.A) oA = 'Benar';
          if (!oB && !optImg.B) oB = 'Salah';
        }

        rawRows.push({
          mapel: mapel,
          kategori_paket: katMatch ? katMatch[1].trim() : (defaultKategori || 'Umum'),
          topik_kd: topikMatch ? topikMatch[1].trim() : 'Umum',
          tingkat_kesulitan: 'Sedang',
          tipe_soal: tipe,
          pertanyaan_html: qClean || ((qImg || optImg.A) ? 'Perhatikan gambar berikut!' : ''),
          url_gambar_drive: '',
          _imageBase64: qImg ? qImg.base64 : '', _imageMime: qImg ? qImg.mimeType : '', _imageName: qImg ? qImg.filename : '',
          opsi_a: oA, opsi_b: oB, opsi_c: oC, opsi_d: oD,
          gambar_opsi_a: '', gambar_opsi_b: '', gambar_opsi_c: '', gambar_opsi_d: '',
          _imgOptA: optImg.A ? optImg.A.base64 : '', _imgOptAMime: optImg.A ? optImg.A.mimeType : '', _imgOptAName: optImg.A ? optImg.A.filename : '',
          _imgOptB: optImg.B ? optImg.B.base64 : '', _imgOptBMime: optImg.B ? optImg.B.mimeType : '', _imgOptBName: optImg.B ? optImg.B.filename : '',
          _imgOptC: optImg.C ? optImg.C.base64 : '', _imgOptCMime: optImg.C ? optImg.C.mimeType : '', _imgOptCName: optImg.C ? optImg.C.filename : '',
          _imgOptD: optImg.D ? optImg.D.base64 : '', _imgOptDMime: optImg.D ? optImg.D.mimeType : '', _imgOptDName: optImg.D ? optImg.D.filename : '',
          kunci_jawaban: normalizeKunciSoal(kunciRaw, tipe),
          bobot_skor: 1,
          pembahasan: cleanMultilineText(bahasLines.join('\n'))
        });
      });
    }

    if (!rawRows.length) {
      throw new Error('Tidak ditemukan soal valid pada file Word (.docx) tersebut. Pastikan memakai Template Tabel Word atau penomoran 1. ... A. ... B. ... Kunci: ...');
    }
    return rawRows.map(validateSoalRow);
  }

  async function parseSoalFile(file, defaultMapel, defaultKategori) {
    var ext = extOf(file.name);
    if (ext === 'docx') {
      return parseDocxSoalFile(file, defaultMapel, defaultKategori);
    }
    if (ext === 'doc') {
      throw new Error('Format .doc lama (Word 97-2003) tidak dapat dibaca langsung. Buka file di Word lalu klik Save As -> Word Document (.docx).');
    }
    if (['xlsx', 'xls', 'csv'].indexOf(ext) === -1) {
      throw new Error('Gunakan file Word (.docx) atau Excel (.xlsx / .xls / .csv) sesuai template yang disediakan.');
    }
    if (!window.XLSX) throw new Error('Pustaka SheetJS belum siap. Muat ulang halaman.');

    var buf = await file.arrayBuffer();
    var wb = window.XLSX.read(buf, { type: 'array' });
    var sheetName = pickMainSheetName(wb);
    var sheet = wb.Sheets[sheetName];
    var ref = sheet['!ref'] || 'A1';
    var range = window.XLSX.utils.decode_range(ref);
    var imgsByCell = (ext === 'xlsx') ? await extractXlsxImagesByCell(buf, sheetName, sheet, range.s.r) : {};

    var aoa = window.XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', blankrows: true, range: range });
    if (!aoa.length) throw new Error('Sheet utama file Excel masih kosong.');

    var headers = aoa[0].map(function (h) { return String(h || '').trim(); });
    var colSlotMap = headers.map(classifyHeaderSlot);
    var endRowImg = range.e.r;
    Object.keys(imgsByCell).forEach(function (k) {
      var rNum = Number(k.split(':')[0]);
      if (rNum > endRowImg) endRowImg = rNum;
    });

    var rawRows = [];
    var maxDataIdx = Math.max(aoa.length - 1, endRowImg - range.s.r);

    for (var i = 1; i <= maxDataIdx; i++) {
      var rowArr = aoa[i] || [];
      var excelRow = range.s.r + i;
      var r = {};
      headers.forEach(function (hk, colIdx) {
        if (hk) r[hk] = rowArr[colIdx] !== undefined ? rowArr[colIdx] : '';
      });

      var rowImgs = { soal: null, imgA: null, imgB: null, imgC: null, imgD: null };
      var maxCol = Math.max(headers.length - 1, 18);
      for (var c = 0; c <= maxCol; c++) {
        var listAtCell = imgsByCell[excelRow + ':' + c];
        if (!listAtCell || !listAtCell.length) continue;
        var slot = colSlotMap[c] || '';
        var picked = listAtCell[0];
        if (slot === 'imgA' || slot === 'optA') {
          if (!rowImgs.imgA) rowImgs.imgA = picked;
        } else if (slot === 'imgB' || slot === 'optB') {
          if (!rowImgs.imgB) rowImgs.imgB = picked;
        } else if (slot === 'imgC' || slot === 'optC') {
          if (!rowImgs.imgC) rowImgs.imgC = picked;
        } else if (slot === 'imgD' || slot === 'optD') {
          if (!rowImgs.imgD) rowImgs.imgD = picked;
        } else if (slot === 'soal' || !rowImgs.soal) {
          rowImgs.soal = picked;
        }
      }

      var mapelVal = String(r.mapel || r.Mapel || r.Mata_Pelajaran || defaultMapel || 'Bahasa Indonesia').trim();
      var imgUrl = normalizeDriveUrl(r.Gambar_Soal || r.Link_Gambar_Opsional || r.Link_Gambar || r.url_gambar_drive || r.Gambar || r.gambar || '');
      var urlOptA = normalizeDriveUrl(r.Gambar_Opsi_A || r.gambar_opsi_a || '');
      var urlOptB = normalizeDriveUrl(r.Gambar_Opsi_B || r.gambar_opsi_b || '');
      var urlOptC = normalizeDriveUrl(r.Gambar_Opsi_C || r.gambar_opsi_c || '');
      var urlOptD = normalizeDriveUrl(r.Gambar_Opsi_D || r.gambar_opsi_d || '');

      var qTxt = cleanMultilineText(r.Pertanyaan || r.pertanyaan || r.pertanyaan_html || r.Soal || r.soal || '');
      var oA = cleanOptionText(r.Opsi_A || r.opsi_a || r.A || '', 'A');
      var oB = cleanOptionText(r.Opsi_B || r.opsi_b || r.B || '', 'B');
      var oC = cleanOptionText(r.Opsi_C || r.opsi_c || r.C || '', 'C');
      var oD = cleanOptionText(r.Opsi_D || r.opsi_d || r.D || '', 'D');
      var kunciRaw = String(r.Kunci_Jawaban !== undefined ? r.Kunci_Jawaban : (r.kunci_jawaban !== undefined ? r.kunci_jawaban : (r.Kunci !== undefined ? r.Kunci : (r.kunci || ''))));
      var tipe = resolveEffectiveTipe(r.Tipe_Soal || r.tipe_soal || r.Tipe || r.tipe || 'PG', kunciRaw);

      var hasAnyContent = !!(qTxt || imgUrl || rowImgs.soal || oA || oB || rowImgs.imgA || rowImgs.imgB || urlOptA || urlOptB || kunciRaw.trim());
      if (!hasAnyContent) continue;

      if (tipe === 'Benar_Salah') {
        if (!oA && !rowImgs.imgA && !urlOptA) oA = 'Benar';
        if (!oB && !rowImgs.imgB && !urlOptB) oB = 'Salah';
      }

      rawRows.push({
        mapel: /matematika/i.test(mapelVal) ? 'Matematika' : (/bahasa/i.test(mapelVal) ? 'Bahasa Indonesia' : mapelVal),
        kategori_paket: String(r.kategori_paket || r.Kategori || r.Paket || r.TryOut || defaultKategori || 'Umum').trim(),
        topik_kd: cleanMultilineText(r.Topik_Materi || r.topik_kd || r.Topik || r.KD || r.Materi || 'Umum') || 'Umum',
        tingkat_kesulitan: cleanMultilineText(r.Tingkat_Kesulitan || r.tingkat_kesulitan || r.Kesulitan || 'Sedang') || 'Sedang',
        tipe_soal: tipe,
        pertanyaan_html: qTxt || ((imgUrl || rowImgs.soal || rowImgs.imgA) ? 'Perhatikan gambar berikut!' : ''),
        url_gambar_drive: imgUrl,
        _imageBase64: rowImgs.soal ? rowImgs.soal.base64 : '',
        _imageMime: rowImgs.soal ? rowImgs.soal.mimeType : '',
        _imageName: rowImgs.soal ? rowImgs.soal.filename : '',
        opsi_a: oA, opsi_b: oB, opsi_c: oC, opsi_d: oD,
        gambar_opsi_a: urlOptA, gambar_opsi_b: urlOptB, gambar_opsi_c: urlOptC, gambar_opsi_d: urlOptD,
        _imgOptA: rowImgs.imgA ? rowImgs.imgA.base64 : '', _imgOptAMime: rowImgs.imgA ? rowImgs.imgA.mimeType : '', _imgOptAName: rowImgs.imgA ? rowImgs.imgA.filename : '',
        _imgOptB: rowImgs.imgB ? rowImgs.imgB.base64 : '', _imgOptBMime: rowImgs.imgB ? rowImgs.imgB.mimeType : '', _imgOptBName: rowImgs.imgB ? rowImgs.imgB.filename : '',
        _imgOptC: rowImgs.imgC ? rowImgs.imgC.base64 : '', _imgOptCMime: rowImgs.imgC ? rowImgs.imgC.mimeType : '', _imgOptCName: rowImgs.imgC ? rowImgs.imgC.filename : '',
        _imgOptD: rowImgs.imgD ? rowImgs.imgD.base64 : '', _imgOptDMime: rowImgs.imgD ? rowImgs.imgD.mimeType : '', _imgOptDName: rowImgs.imgD ? rowImgs.imgD.filename : '',
        kunci_jawaban: normalizeKunciSoal(kunciRaw, tipe),
        bobot_skor: Math.max(1, Number(r.Bobot || r.bobot_skor || r.Skor || 1) || 1),
        pembahasan: cleanMultilineText(r.Pembahasan || r.pembahasan || '')
      });
    }

    if (!rawRows.length) {
      throw new Error('Tidak ditemukan baris soal di sheet utama file Excel tersebut.');
    }
    return rawRows.map(validateSoalRow);
  }

  function normalizeTipeSurvei(raw) {
    var s = String(raw || 'Skala_Penilaian').trim().toUpperCase();
    if (s.indexOf('KOMPLEKS') > -1 || s.indexOf('MULTI') > -1) return 'PG_Kompleks';
    if (s === 'PG' || s.indexOf('PILIHAN') > -1) return 'PG';
    if (s.indexOf('ISIAN') > -1 || s.indexOf('TEKS') > -1 || s.indexOf('ESAI') > -1) return 'Isian';
    return 'Skala_Penilaian';
  }

  function normalizeArahSkor(raw) {
    var s = String(raw || 'Positif').trim().toLowerCase();
    return (s.indexOf('neg') > -1 || s.indexOf('balik') > -1 || s.indexOf('rev') > -1) ? 'Negatif' : 'Positif';
  }

  async function parseSurveiFile(file) {
    var ext = extOf(file.name);
    if (['xlsx', 'xls', 'csv'].indexOf(ext) === -1) {
      throw new Error('Gunakan file Excel (.xlsx, .xls, atau .csv) sesuai Template Excel Survei.');
    }
    if (!window.XLSX) throw new Error('Pustaka SheetJS belum siap.');

    var buf = await file.arrayBuffer();
    var wb = window.XLSX.read(buf, { type: 'array' });
    var sheet = wb.Sheets[pickMainSheetName(wb)];
    var json = window.XLSX.utils.sheet_to_json(sheet, { defval: '' });
    var list = [];

    json.forEach(function (r) {
      var teks = cleanMultilineText(r.Pertanyaan || r.teks_pertanyaan || r.pertanyaan || '');
      if (!teks) return;
      var dim = cleanMultilineText(
        r.Indikator_Rapor || r.Dimensi_Karakter || r.Dimensi_Aspek || r.dimensi_aspek || r.Indikator || r.Dimensi || 'D.1 Kualitas Pembelajaran'
      ) || 'D.1 Kualitas Pembelajaran';
      var tipe = normalizeTipeSurvei(r.Tipe_Pertanyaan || r.tipe_pertanyaan || r.Tipe || 'Skala_Penilaian');
      var arah = normalizeArahSkor(r.Arah_Skor || r.arah_skor || r.Polaritas || 'Positif');
      var opsiRaw = String(r.Opsi_Pilihan !== undefined ? r.Opsi_Pilihan : (r.opsi !== undefined ? r.opsi : (r.Opsi || ''))).trim();

      var optArr = opsiRaw ? opsiRaw.split('|').map(function (x) { return x.trim(); }).filter(Boolean) : [];
      if (tipe === 'Skala_Penilaian' && optArr.length === 1) {
        var alias = optArr[0].toUpperCase();
        if (alias === 'FREKUENSI') optArr = ['Tidak Pernah', 'Kadang-kadang', 'Sering', 'Selalu'];
        else if (alias === 'SETUJU') optArr = ['Sangat Tidak Setuju', 'Tidak Setuju', 'Setuju', 'Sangat Setuju'];
      }
      var meta = tipe === 'Skala_Penilaian'
        ? {
            min: 1,
            max: optArr.length || 4,
            labels: optArr.length ? optArr : ['Sangat Tidak Setuju', 'Tidak Setuju', 'Setuju', 'Sangat Setuju'],
            arah_skor: arah
          }
        : (tipe === 'Isian'
            ? { placeholder: opsiRaw || 'Tulis jawaban Anda...', arah_skor: 'Positif' }
            : { options: optArr, arah_skor: 'Positif' });

      var wajibRaw = r.Wajib_Isi !== undefined ? r.Wajib_Isi : (r.wajib_isi !== undefined ? r.wajib_isi : 'true');
      list.push({
        nomor_urut: Number(r.No || r.nomor_urut || (list.length + 1)) || (list.length + 1),
        dimensi_aspek: dim,
        tipe_pertanyaan: tipe,
        arah_skor: (tipe === 'Skala_Penilaian') ? arah : 'Positif',
        teks_pertanyaan: teks,
        opsi_atau_skala: meta,
        wajib_isi: String(wajibRaw).trim().toLowerCase() !== 'false' && String(wajibRaw).trim().toLowerCase() !== 'tidak'
      });
    });

    if (!list.length) {
      throw new Error('Tidak ditemukan pertanyaan survei yang terisi pada kolom "Pertanyaan".');
    }

    return list.map(function (q, idx) {
      var errs = [];
      if (!q.teks_pertanyaan) errs.push('Teks pertanyaan kosong');
      if ((q.tipe_pertanyaan === 'PG' || q.tipe_pertanyaan === 'PG_Kompleks') && (!q.opsi_atau_skala.options || q.opsi_atau_skala.options.length < 2)) {
        errs.push('Minimal 2 opsi pilihan (pisahkan dengan |)');
      }
      return { rowNum: idx + 1, valid: errs.length === 0, errors: errs, data: q };
    });
  }

  async function parseUsersExcel(file) {
    if (!window.XLSX) throw new Error('Pustaka SheetJS belum siap.');
    var buf = await file.arrayBuffer();
    var ext = extOf(file.name);
    var wb = window.XLSX.read(buf, { type: 'array', raw: ext === 'csv' });
    var json = window.XLSX.utils.sheet_to_json(wb.Sheets[pickMainSheetName(wb)], { defval: '', raw: false });
    return json.map(function (r) {
      var rawUname = String(r.username_nisn || r.NISN || r.Username || '').trim().replace(/^'(?=\d+$)/, '');
      return {
        username_nisn: rawUname,
        nama_lengkap: String(r.nama_lengkap || r.Nama || '').trim(),
        peran: String(r.peran || r.Role || 'Siswa').trim(),
        kelas_rombel: String(r.kelas_rombel || r.Kelas || '').trim(),
        password: String(r.password || r.Password || r.kata_sandi || r.Kata_Sandi || r.sandi || r.Sandi || '').trim(),
        id_sekolah: String(r.id_sekolah || r.ID_Sekolah || '').trim(),
        nama_sekolah: String(r.nama_sekolah || r.Sekolah || r.Nama_Sekolah || '').trim()
      };
    }).filter(function (u) { return u.username_nisn && u.nama_lengkap; });
  }

  function sampleSoalRowsForTemplate(mapel) {
    var isMtk = /matematika/i.test(String(mapel || ''));
    return isMtk
      ? [
          {
            No: 1, Tipe_Soal: 'PG', Topik_Materi: 'Operasi Hitung Bilangan', Tingkat_Kesulitan: 'Mudah',
            Pertanyaan: 'Ibu membeli 3 kotak pensil. Setiap kotak berisi 12 pensil.\nJika 8 pensil diberikan kepada adik, sisa pensil Ibu adalah...',
            Opsi_A: '24 pensil', Opsi_B: '28 pensil', Opsi_C: '30 pensil', Opsi_D: '36 pensil',
            Kunci_Jawaban: 'B', Bobot: 1, Pembahasan: 'Total pensil = 3 x 12 = 36. Sisa = 36 - 8 = 28 pensil.'
          },
          {
            No: 2, Tipe_Soal: 'PG_Kompleks', Topik_Materi: 'Bangun Datar', Tingkat_Kesulitan: 'Sedang',
            Pertanyaan: 'Perhatikan sifat bangun datar Persegi dengan sisi 10 cm.\nPilih DUA pernyataan yang benar di bawah ini!',
            Opsi_A: 'Keliling persegi adalah 40 cm', Opsi_B: 'Luas persegi adalah 40 cm2', Opsi_C: 'Luas persegi adalah 100 cm2', Opsi_D: 'Memiliki 3 sisi sama panjang',
            Kunci_Jawaban: 'A,C', Bobot: 2, Pembahasan: 'Keliling = 4 x 10 = 40 cm dan Luas = 10 x 10 = 100 cm2.'
          },
          {
            No: 3, Tipe_Soal: 'PGK_Kategori', Topik_Materi: 'Pecahan & Persen', Tingkat_Kesulitan: 'Sedang',
            Pertanyaan: 'Ibu membeli 2 bungkus tepung masing-masing 3/4 kg, lalu digunakan 1/2 kg untuk membuat kue.\nTentukan Benar atau Salah untuk setiap pernyataan berikut!',
            Opsi_A: 'Berat total tepung yang dibeli Ibu adalah 1,5 kg', Opsi_B: 'Sisa tepung Ibu setelah dipakai adalah 1/4 kg', Opsi_C: 'Sisa tepung lebih berat daripada tepung yang digunakan', Opsi_D: '',
            Kunci_Jawaban: 'B,S,B', Bobot: 2, Pembahasan: 'Total 1,5 kg (Benar); sisa 1,5 - 0,5 = 1 kg bukan 1/4 kg (Salah); 1 kg > 0,5 kg (Benar).'
          },
          {
            No: 4, Tipe_Soal: 'PGK_Kategori', Topik_Materi: 'Pengukuran Waktu', Tingkat_Kesulitan: 'Sedang',
            Pertanyaan: 'Ujian TKA dimulai pukul 08.00 WIB dan berlangsung selama 75 menit.\nTentukan Sesuai atau Tidak Sesuai untuk setiap pernyataan berikut!',
            Opsi_A: 'Ujian selesai tepat pukul 09.15 WIB', Opsi_B: 'Lama waktu 75 menit sama dengan 1 jam 25 menit', Opsi_C: 'Jika siswa selesai pukul 09.00, ia menyelesaikan 15 menit lebih cepat', Opsi_D: '',
            Kunci_Jawaban: 'Sesuai,Tidak Sesuai,Sesuai', Bobot: 2, Pembahasan: '08.00 + 75 mnt = 09.15 (Sesuai); 75 mnt = 1 jam 15 mnt (Tidak Sesuai); 09.15 - 09.00 = 15 mnt (Sesuai).'
          },
          {
            No: 5, Tipe_Soal: 'Isian_Singkat', Topik_Materi: 'Rata-rata Data', Tingkat_Kesulitan: 'Sedang',
            Pertanyaan: 'Nilai ulangan Matematika Rina adalah 80, 90, 85, dan 85.\nBerapakah nilai rata-rata Rina? (Tulis angka saja)',
            Opsi_A: '', Opsi_B: '', Opsi_C: '', Opsi_D: '',
            Kunci_Jawaban: '85', Bobot: 1, Pembahasan: 'Jumlah = 340 dibagi 4 ulangan = 85.'
          }
        ]
      : [
          {
            No: 1, Tipe_Soal: 'PG', Topik_Materi: 'Ide Pokok Paragraf', Tingkat_Kesulitan: 'Mudah',
            Pertanyaan: 'Bacalah paragraf berikut dengan saksama!\n"Setiap pagi sebelum pelajaran dimulai, siswa kelas 6 membaca buku cerita di pojok baca. Kebiasaan selama 15 menit ini melatih kelancaran membaca dan memperkaya kosakata siswa."\n\nIde pokok paragraf tersebut adalah...',
            Opsi_A: 'Bel masuk sekolah berbunyi pagi hari', Opsi_B: 'Manfaat kegiatan membaca 15 menit sebelum pelajaran', Opsi_C: 'Siswa kelas 6 wajib membeli buku cerita baru', Opsi_D: 'Pojok baca kelas harus selalu dikunci',
            Kunci_Jawaban: 'B', Bobot: 1, Pembahasan: 'Kalimat utama membahas dampak positif kebiasaan membaca 15 menit sebelum pelajaran.'
          },
          {
            No: 2, Tipe_Soal: 'PG_Kompleks', Topik_Materi: 'Kalimat Efektif', Tingkat_Kesulitan: 'Sedang',
            Pertanyaan: 'Pilih DUA kalimat yang sudah ditulis secara efektif dan sesuai kaidah bahasa Indonesia baku!',
            Opsi_A: 'Para murid-murid sedang berbaris di lapangan.', Opsi_B: 'Peserta didik kelas 6 mengikuti simulasi dengan tertib.', Opsi_C: 'Agar supaya lulus ujian, kita harus rajin belajar.', Opsi_D: 'Ibu guru membagikan lembar pembahasan setelah ujian usai.',
            Kunci_Jawaban: 'B,D', Bobot: 2, Pembahasan: 'Kalimat A dan C tidak efektif karena pemborosan kata ("para murid-murid" dan "agar supaya").'
          },
          {
            No: 3, Tipe_Soal: 'PGK_Kategori', Topik_Materi: 'Pemahaman Teks Informasi', Tingkat_Kesulitan: 'Sedang',
            Pertanyaan: 'Bacalah teks berikut!\n"Terumbu karang menjadi tempat berlindung ikan-ikan kecil dari pemangsa besar. Penangkapan ikan menggunakan pukat harimau dapat merusak terumbu karang dalam hitungan hari, padahal pemulihannya memakan waktu puluhan tahun."\n\nTentukan Sesuai atau Tidak Sesuai dengan isi teks untuk setiap pernyataan berikut!',
            Opsi_A: 'Terumbu karang berperan sebagai tempat perlindungan bagi ikan-ikan kecil', Opsi_B: 'Penggunaan pukat harimau terbukti membantu melestarikan terumbu karang', Opsi_C: 'Kerusakan terumbu karang membutuhkan waktu lama untuk pulih kembali', Opsi_D: '',
            Kunci_Jawaban: 'Sesuai,Tidak Sesuai,Sesuai', Bobot: 2, Pembahasan: 'Pernyataan 1 dan 3 tertulis jelas di teks, sedangkan pukat harimau justru merusak terumbu karang.'
          },
          {
            No: 4, Tipe_Soal: 'PGK_Kategori', Topik_Materi: 'Struktur Pantun', Tingkat_Kesulitan: 'Mudah',
            Pertanyaan: 'Perhatikan pantun berikut:\nPergi ke pasar membeli mangga,\nJangan lupa membeli duku.\nRajinlah membaca sejak muda,\nKelak berguna di masa depanmu.\n\nTentukan Benar atau Salah pernyataan mengenai pantun di atas!',
            Opsi_A: 'Baris kesatu dan kedua disebut sampiran', Opsi_B: 'Pantun tersebut bersajak a-a-a-a', Opsi_C: 'Amanat pantun mengajak rajin membaca sejak muda', Opsi_D: '',
            Kunci_Jawaban: 'B,S,B', Bobot: 2, Pembahasan: 'Sajak pantun adalah a-b-a-b (mangga/duku/muda/depanmu), sehingga pernyataan ke-2 salah.'
          },
          {
            No: 5, Tipe_Soal: 'Isian_Singkat', Topik_Materi: 'Sinonim & Makna Kata', Tingkat_Kesulitan: 'Mudah',
            Pertanyaan: 'Anton berlatih soal matematika dengan tekun agar meraih nilai terbaik.\nKata yang bermakna sama (sinonim) dengan kata "gigih" pada teks di atas adalah... (tulis satu kata)',
            Opsi_A: '', Opsi_B: '', Opsi_C: '', Opsi_D: '',
            Kunci_Jawaban: 'tekun', Bobot: 1, Pembahasan: 'Gigih memiliki persamaan arti dengan tekun atau rajin berusaha.'
          }
        ];
  }

  // ============================================
  // GENERATOR TEMPLATE WORD (.DOCX) BERGAMBAR TABEL
  // ============================================
  function xmlEsc(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function makeWordCell(text, widthDxa, isHeader) {
    var lines = String(text === undefined || text === null ? '' : text).split(/\r?\n/);
    if (!lines.length) lines = [''];
    var runStyle = isHeader
      ? '<w:rPr><w:b/><w:color w:val="FFFFFF"/><w:sz w:val="18"/></w:rPr>'
      : '<w:rPr><w:sz w:val="18"/></w:rPr>';
    var paras = lines.map(function (ln) {
      return '<w:p><w:pPr><w:spacing w:before="40" w:after="40"/></w:pPr><w:r>' + runStyle + '<w:t xml:space="preserve">' + xmlEsc(ln) + '</w:t></w:r></w:p>';
    }).join('');
    var shd = isHeader ? '<w:shd w:val="clear" w:color="auto" w:fill="1E3A8A"/>' : '';
    return '<w:tc><w:tcPr><w:tcW w:w="' + widthDxa + '" w:type="dxa"/>' + shd + '</w:tcPr>' + paras + '</w:tc>';
  }

  async function downloadTemplateSoalDocx(mapel, kategoriPaket) {
    if (!window.JSZip) {
      alert('Pustaka pembangun Word (.docx) belum siap. Muat ulang halaman.');
      return;
    }
    var isMtk = /matematika/i.test(String(mapel || ''));
    var sampleRows = sampleSoalRowsForTemplate(mapel);

    var cols = [
      { label: 'No', w: 550 },
      { label: 'Tipe', w: 1150 },
      { label: 'Topik', w: 1350 },
      { label: 'Pertanyaan (+ Gambar)', w: 3200 },
      { label: 'Opsi A (+ Gambar)', w: 1600 },
      { label: 'Opsi B (+ Gambar)', w: 1600 },
      { label: 'Opsi C (+ Gambar)', w: 1600 },
      { label: 'Opsi D (+ Gambar)', w: 1600 },
      { label: 'Kunci', w: 850 },
      { label: 'Pembahasan', w: 1900 }
    ];

    var gridXml = '<w:tblGrid>' + cols.map(function (c) { return '<w:gridCol w:w="' + c.w + '"/>'; }).join('') + '</w:tblGrid>';
    var hdrRowXml = '<w:tr><w:trPr><w:tblHeader/><w:cantSplit/></w:trPr>' +
      cols.map(function (c) { return makeWordCell(c.label, c.w, true); }).join('') +
    '</w:tr>';

    var bodyRowsXml = sampleRows.map(function (r) {
      var vals = [r.No, r.Tipe_Soal, r.Topik_Materi, r.Pertanyaan, r.Opsi_A, r.Opsi_B, r.Opsi_C, r.Opsi_D, r.Kunci_Jawaban, r.Pembahasan];
      return '<w:tr><w:trPr><w:cantSplit/></w:trPr>' +
        vals.map(function (v, ci) { return makeWordCell(v, cols[ci].w, false); }).join('') +
      '</w:tr>';
    }).join('');

    var tblBorders =
      '<w:tblBorders>' +
        '<w:top w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>' +
        '<w:left w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>' +
        '<w:bottom w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>' +
        '<w:right w:val="single" w:sz="6" w:space="0" w:color="94A3B8"/>' +
        '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
        '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
      '</w:tblBorders>';

    var tblPr = '<w:tblPr><w:tblW w:w="15400" w:type="dxa"/>' + tblBorders +
      '<w:tblCellMar><w:top w:w="80" w:type="dxa"/><w:left w:w="100" w:type="dxa"/><w:bottom w:w="80" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar>' +
    '</w:tblPr>';

    var titleText = 'TEMPLATE IMPORT SOAL CBT TKA SD 2027 — ' + (isMtk ? 'MATEMATIKA' : 'BAHASA INDONESIA');
    var guide1 = 'CARA PENGISIAN: 1) Tempel (Ctrl+V / Insert Picture) gambar langsung di dalam kolom "Pertanyaan" atau langsung di dalam kotak "Opsi A / B / C / D".';
    var guide2 = '2) Opsi A-D menjadi Pernyataan 1-4 pada soal PGK_Kategori. Tipe: PG | PG_Kompleks (kunci A,C) | PGK_Kategori (kunci B,S,B atau Sesuai,Tidak Sesuai,Sesuai) | Isian_Singkat.';

    var docXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:body>' +
          '<w:p><w:r><w:rPr><w:b/><w:color w:val="0F275C"/><w:sz w:val="26"/></w:rPr><w:t>' + xmlEsc(titleText) + '</w:t></w:r></w:p>' +
          '<w:p><w:r><w:rPr><w:sz w:val="18"/><w:color w:val="334155"/></w:rPr><w:t>' + xmlEsc(guide1) + '</w:t></w:r></w:p>' +
          '<w:p><w:r><w:rPr><w:sz w:val="18"/><w:color w:val="334155"/></w:rPr><w:t>' + xmlEsc(guide2) + '</w:t></w:r></w:p>' +
          '<w:tbl>' + tblPr + gridXml + hdrRowXml + bodyRowsXml + '</w:tbl>' +
          '<w:p/>' +
          '<w:sectPr><w:pgSz w:w="16838" w:h="11906" w:orient="landscape"/><w:pgMar w:top="720" w:right="720" w:bottom="720" w:left="720"/></w:sectPr>' +
        '</w:body>' +
      '</w:document>';

    var contentTypesXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '</Types>';

    var rootRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '</Relationships>';

    var docRelsXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>';

    var zip = new window.JSZip();
    zip.file('[Content_Types].xml', contentTypesXml);
    zip.folder('_rels').file('.rels', rootRelsXml);
    zip.folder('word').file('document.xml', docXml);
    zip.folder('word').folder('_rels').file('document.xml.rels', docRelsXml);

    var blob = await zip.generateAsync({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var label = String(kategoriPaket || (isMtk ? 'Matematika' : 'Bahasa_Indonesia')).replace(/[^A-Za-z0-9]+/g, '_');
    a.href = url;
    a.download = 'Template_Word_Soal_' + label + '.docx';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1000);
  }

  function downloadTemplateSoal(mapel, kategoriPaket) {
    if (!window.XLSX) return;
    var isMtk = /matematika/i.test(String(mapel || ''));
    var baseRows = sampleSoalRowsForTemplate(mapel);
    var rows = baseRows.map(function (r) {
      return {
        No: r.No, Tipe_Soal: r.Tipe_Soal, Topik_Materi: r.Topik_Materi, Tingkat_Kesulitan: r.Tingkat_Kesulitan,
        Pertanyaan: r.Pertanyaan, Gambar_Soal: '',
        Opsi_A: r.Opsi_A, Opsi_B: r.Opsi_B, Opsi_C: r.Opsi_C, Opsi_D: r.Opsi_D,
        Gambar_Opsi_A: '', Gambar_Opsi_B: '', Gambar_Opsi_C: '', Gambar_Opsi_D: '',
        Kunci_Jawaban: r.Kunci_Jawaban, Bobot: r.Bobot, Pembahasan: r.Pembahasan
      };
    });

    var guideRows = [
      { Kolom: 'Tipe_Soal', Aturan_Pengisian: 'Isi salah satu: PG | PG_Kompleks | PGK_Kategori (Tabel Benar/Salah atau Sesuai/Tidak Sesuai) | Isian_Singkat | Benar_Salah' },
      { Kolom: 'Pertanyaan', Aturan_Pengisian: 'Gunakan Alt + Enter di Excel untuk membuat paragraf bacaan/stimulus dan pertanyaan agar tampil rapi (termasuk split-screen bacaan di desktop).' },
      { Kolom: 'Gambar_Soal (Insert Langsung)', Aturan_Pengisian: 'Di Excel klik Insert -> Pictures lalu taruh gambar tepat di kolom Gambar_Soal pada baris soalnya. Untuk soal penuh gambar, Template Word (.docx) lebih disarankan.' },
      { Kolom: 'Opsi_A s/d Opsi_D', Aturan_Pengisian: 'Untuk PG/PG_Kompleks: teks pilihan tanpa awalan "A. ". Untuk PGK_Kategori: isi 2 s/d 4 butir pernyataan di Opsi_A s/d Opsi_D (kosongkan yang tidak dipakai).' },
      { Kolom: 'Gambar_Opsi_A s/d D', Aturan_Pengisian: 'Sisipkan gambar pilihan A, B, C, atau D langsung di kolom Gambar_Opsi_A..D pada baris soal yang sama.' },
      { Kolom: 'Kunci_Jawaban', Aturan_Pengisian: 'PG: A/B/C/D | PG_Kompleks: A,C | PGK_Kategori: B,S,B (untuk Benar/Salah) atau Sesuai,Tidak Sesuai,Sesuai | Isian_Singkat: teks jawaban.' }
    ];

    var ws = window.XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 }, { wch: 15 }, { wch: 22 }, { wch: 15 },
      { wch: 48 }, { wch: 20 },
      { wch: 22 }, { wch: 22 }, { wch: 22 }, { wch: 22 },
      { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 18 },
      { wch: 14 }, { wch: 8 }, { wch: 36 }
    ];
    ws['!rows'] = [{ hpt: 24 }, { hpt: 52 }, { hpt: 52 }, { hpt: 68 }, { hpt: 68 }, { hpt: 48 }];

    var wsGuide = window.XLSX.utils.json_to_sheet(guideRows);
    wsGuide['!cols'] = [{ wch: 28 }, { wch: 96 }];

    var wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Soal_TKA');
    window.XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan_Pengisian');
    var label = String(kategoriPaket || (isMtk ? 'Matematika' : 'Bahasa_Indonesia')).replace(/[^A-Za-z0-9]+/g, '_');
    window.XLSX.writeFile(wb, 'Template_Excel_Soal_' + label + '.xlsx');
  }

  function writeSurveiTemplateWorkbook(rows, guideRows, sheetTitle, guideTitle, fileName) {
    if (!window.XLSX) return;
    var ws = window.XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 5 }, { wch: 30 }, { wch: 18 }, { wch: 11 }, { wch: 56 }, { wch: 34 }, { wch: 10 }];
    var wsGuide = window.XLSX.utils.json_to_sheet(guideRows);
    wsGuide['!cols'] = [{ wch: 24 }, { wch: 102 }];

    var wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, sheetTitle);
    window.XLSX.utils.book_append_sheet(wb, wsGuide, guideTitle);
    window.XLSX.writeFile(wb, fileName);
  }

  function downloadTemplateSurvei() {
    var rows = [
      {
        No: 1, Indikator_Rapor: 'D.1 Kualitas Pembelajaran', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Guru menjelaskan materi Bahasa Indonesia dan Matematika secara runtut sehingga mudah saya pahami.',
        Opsi_Pilihan: 'Sangat Tidak Setuju|Tidak Setuju|Setuju|Sangat Setuju', Wajib_Isi: 'TRUE'
      },
      {
        No: 2, Indikator_Rapor: 'D.2 Refleksi Pembelajaran', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Setelah latihan atau ulangan, guru menjelaskan bagian yang masih keliru agar saya bisa memperbaikinya.',
        Opsi_Pilihan: 'FREKUENSI', Wajib_Isi: 'TRUE'
      },
      {
        No: 3, Indikator_Rapor: 'D.3 Dukungan Sekolah', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Sekolah menyediakan buku bacaan dan jadwal latihan komputer yang mendukung persiapan TKA.',
        Opsi_Pilihan: 'SETUJU', Wajib_Isi: 'TRUE'
      },
      {
        No: 4, Indikator_Rapor: 'D.4 Iklim Keamanan Sekolah', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Saya merasa aman saat berada di ruang kelas, halaman, maupun kantin sekolah tanpa takut diganggu.',
        Opsi_Pilihan: 'SETUJU', Wajib_Isi: 'TRUE'
      },
      {
        No: 5, Indikator_Rapor: 'D.4 Iklim Keamanan Sekolah', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Negatif',
        Pertanyaan: 'Di lingkungan sekolah saya masih sering terjadi siswa mengejek atau mengucilkan temannya.',
        Opsi_Pilihan: 'FREKUENSI', Wajib_Isi: 'TRUE'
      },
      {
        No: 6, Indikator_Rapor: 'D.6 Iklim Kesetaraan Gender', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Guru memberi kesempatan yang sama kepada siswa laki-laki dan perempuan dalam diskusi kelompok.',
        Opsi_Pilihan: 'SETUJU', Wajib_Isi: 'TRUE'
      },
      {
        No: 7, Indikator_Rapor: 'D.8 Iklim Kebinekaan', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Siswa di sekolah saling menghormati meskipun berbeda agama, suku, atau bahasa daerah.',
        Opsi_Pilihan: 'SETUJU', Wajib_Isi: 'TRUE'
      },
      {
        No: 8, Indikator_Rapor: 'D.10 Iklim Inklusivitas', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Teman-teman di kelas bersedia membantu teman yang kesulitan mengikuti pelajaran.',
        Opsi_Pilihan: 'SETUJU', Wajib_Isi: 'TRUE'
      },
      {
        No: 9, Indikator_Rapor: 'Kesiapan & Kebiasaan TKA', Tipe_Pertanyaan: 'PG', Arah_Skor: 'Positif',
        Pertanyaan: 'Situasi di Kelas: Saat latihan komputer CBT mengalami kendala, apa tindakan yang paling sering dilakukan di sekolah Anda?',
        Opsi_Pilihan: 'Guru/pengawas segera membantu dengan tenang|Siswa diminta menunggu giliran bergantian|Dibiarkan hingga waktu latihan habis|Belum pernah latihan memakai komputer',
        Wajib_Isi: 'TRUE'
      },
      {
        No: 10, Indikator_Rapor: 'Saran & Masukan', Tipe_Pertanyaan: 'Isian', Arah_Skor: 'Positif',
        Pertanyaan: 'Tuliskan satu saran Anda agar suasana belajar dan kenyamanan di sekolah menjadi lebih baik:',
        Opsi_Pilihan: 'Tulis saran Anda di sini...', Wajib_Isi: 'FALSE'
      }
    ];

    var extraIndikators = [
      'D.1 Kualitas Pembelajaran', 'D.2 Refleksi Pembelajaran', 'D.3 Dukungan Sekolah',
      'D.4 Iklim Keamanan Sekolah', 'D.6 Iklim Kesetaraan Gender', 'D.8 Iklim Kebinekaan',
      'D.10 Iklim Inklusivitas', 'Kesiapan & Kebiasaan TKA'
    ];
    for (var n = 11; n <= 18; n++) {
      rows.push({
        No: n,
        Indikator_Rapor: extraIndikators[(n - 11) % extraIndikators.length],
        Tipe_Pertanyaan: 'Skala_Penilaian',
        Arah_Skor: 'Positif',
        Pertanyaan: '',
        Opsi_Pilihan: '',
        Wajib_Isi: 'TRUE'
      });
    }

    var guideRows = [
      { Kolom: 'Jumlah Butir Fleksibel', Aturan_Pengisian: 'Baris No. 1–10 adalah contoh siap pakai. Anda bebas menambah atau mengurangi jumlah baris sesuai kebutuhan sekolah; baris dengan kolom Pertanyaan kosong otomatis dilewati saat impor.' },
      { Kolom: 'Indikator_Rapor', Aturan_Pengisian: 'Gunakan indikator Rapor Pendidikan SD: D.1 Kualitas Pembelajaran | D.2 Refleksi Pembelajaran | D.3 Dukungan Sekolah | D.4 Iklim Keamanan Sekolah | D.6 Iklim Kesetaraan Gender | D.8 Iklim Kebinekaan | D.10 Iklim Inklusivitas | Kesiapan & Kebiasaan TKA | Saran & Masukan' },
      { Kolom: 'Tipe_Pertanyaan', Aturan_Pengisian: 'Isi salah satu: Skala_Penilaian | PG | PG_Kompleks | Isian' },
      { Kolom: 'Arah_Skor', Aturan_Pengisian: 'Positif (jawaban Setuju/Selalu bernilai tinggi) atau Negatif (pernyataan masalah/bullying, jawaban Sering/Selalu otomatis dibalik agar skor tidak keliru).' },
      { Kolom: 'Opsi_Pilihan', Aturan_Pengisian: 'Untuk Skala_Penilaian boleh dikosongkan (otomatis Setuju 1–4), ketik SETUJU, ketik FREKUENSI (Tidak Pernah..Selalu), atau tulis label custom dipisah |. Untuk PG/PG_Kompleks wajib minimal 2 opsi dipisah |.' },
      { Kolom: 'Wajib_Isi', Aturan_Pengisian: 'Isi TRUE jika responden wajib mengisi, atau FALSE jika opsional.' }
    ];

    writeSurveiTemplateWorkbook(
      rows,
      guideRows,
      'Survei_Lingkungan',
      'Panduan_Pengisian',
      'Template_Survei_Lingkungan_Belajar_2027.xlsx'
    );
  }

  function downloadTemplateSurveiKarakter() {
    var rows = [
      {
        No: 1, Indikator_Rapor: 'K.1 Beriman & Berakhlak Mulia', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Saya terbiasa berdoa sebelum belajar dan bersikap jujur saat mengerjakan tugas maupun ulangan.',
        Opsi_Pilihan: 'FREKUENSI', Wajib_Isi: 'TRUE'
      },
      {
        No: 2, Indikator_Rapor: 'K.2 Berkebinekaan Global', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Saya mau berteman dan bekerja sama dengan teman dari suku, agama, atau latar belakang apa pun.',
        Opsi_Pilihan: 'SETUJU', Wajib_Isi: 'TRUE'
      },
      {
        No: 3, Indikator_Rapor: 'K.3 Gotong Royong', Tipe_Pertanyaan: 'PG', Arah_Skor: 'Positif',
        Pertanyaan: 'Studi Kasus: Saat kelompokmu mendapat tugas membersihkan kelas, satu teman tidak hadir karena sakit. Sikap terbaikmu adalah...',
        Opsi_Pilihan: 'Membagi tugas bersama teman lain dengan ikhlas|Membiarkan bagian teman yang sakit tidak dikerjakan|Menyuruh satu anak saja mengerjakan semuanya|Menunggu sampai semua anggota lengkap baru bekerja',
        Wajib_Isi: 'TRUE'
      },
      {
        No: 4, Indikator_Rapor: 'K.4 Mandiri', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Saya menyiapkan perlengkapan sekolah dan mengatur jadwal belajar saya tanpa selalu disuruh orang tua.',
        Opsi_Pilihan: 'FREKUENSI', Wajib_Isi: 'TRUE'
      },
      {
        No: 5, Indikator_Rapor: 'K.4 Mandiri', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Negatif',
        Pertanyaan: 'Saya sering tergoda meniru atau bertanya jawaban kepada teman saat menghadapi soal latihan yang sulit.',
        Opsi_Pilihan: 'FREKUENSI', Wajib_Isi: 'TRUE'
      },
      {
        No: 6, Indikator_Rapor: 'K.5 Bernalar Kritis', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Sebelum memilih jawaban soal cerita, saya membaca informasi hingga tuntas dan memeriksa kembali langkah hitungannya.',
        Opsi_Pilihan: 'FREKUENSI', Wajib_Isi: 'TRUE'
      },
      {
        No: 7, Indikator_Rapor: 'K.6 Kreatif', Tipe_Pertanyaan: 'Skala_Penilaian', Arah_Skor: 'Positif',
        Pertanyaan: 'Ketika satu cara menyelesaikan soal belum berhasil, saya mencoba mencari ide atau cara lain yang masuk akal.',
        Opsi_Pilihan: 'SETUJU', Wajib_Isi: 'TRUE'
      },
      {
        No: 8, Indikator_Rapor: 'K.3 Gotong Royong', Tipe_Pertanyaan: 'PG_Kompleks', Arah_Skor: 'Positif',
        Pertanyaan: 'Kebiasaan mana saja yang biasa kamu lakukan bersama teman di sekolah? (Pilih boleh lebih dari satu)',
        Opsi_Pilihan: 'Membantu teman yang tertinggal pelajaran|Menghargai pendapat teman saat diskusi|Berbagi alat tulis saat teman lupa membawa|Menjaga kebersihan kelas bersama',
        Wajib_Isi: 'TRUE'
      },
      {
        No: 9, Indikator_Rapor: 'Saran & Masukan', Tipe_Pertanyaan: 'Isian', Arah_Skor: 'Positif',
        Pertanyaan: 'Tuliskan satu kebiasaan baik yang ingin kamu tingkatkan agar siap menghadapi TKA:',
        Opsi_Pilihan: 'Tulis jawaban jujur Anda di sini...', Wajib_Isi: 'FALSE'
      }
    ];

    var dimKarakter = [
      'K.1 Beriman & Berakhlak Mulia', 'K.2 Berkebinekaan Global', 'K.3 Gotong Royong',
      'K.4 Mandiri', 'K.5 Bernalar Kritis', 'K.6 Kreatif'
    ];
    for (var n = 10; n <= 17; n++) {
      rows.push({
        No: n,
        Indikator_Rapor: dimKarakter[(n - 10) % dimKarakter.length],
        Tipe_Pertanyaan: 'Skala_Penilaian',
        Arah_Skor: 'Positif',
        Pertanyaan: '',
        Opsi_Pilihan: '',
        Wajib_Isi: 'TRUE'
      });
    }

    var guideRows = [
      { Kolom: 'Jumlah Butir Fleksibel', Aturan_Pengisian: 'Baris No. 1–9 adalah contoh siap pakai untuk 6 Dimensi Karakter. Tambahkan atau kurangi baris sesuka Anda; baris dengan kolom Pertanyaan kosong otomatis dilewati.' },
      { Kolom: 'Indikator_Rapor', Aturan_Pengisian: 'Gunakan kode dimensi Survei Karakter SD: K.1 Beriman & Berakhlak Mulia | K.2 Berkebinekaan Global | K.3 Gotong Royong | K.4 Mandiri | K.5 Bernalar Kritis | K.6 Kreatif | Saran & Masukan' },
      { Kolom: 'Tipe_Pertanyaan', Aturan_Pengisian: 'Gunakan Skala_Penilaian (pernyataan sikap/kebiasaan), PG (studi kasus situasi anak SD), PG_Kompleks (pilih lebih dari satu), atau Isian.' },
      { Kolom: 'Arah_Skor', Aturan_Pengisian: 'Positif (kebiasaan baik) atau Negatif (kebiasaan yang perlu dikurangi, misalnya menyontek/menunda belajar — skor otomatis dibalik oleh sistem).' },
      { Kolom: 'Opsi_Pilihan', Aturan_Pengisian: 'Untuk Skala_Penilaian boleh kosong (otomatis Setuju 1–4), ketik SETUJU, ketik FREKUENSI, atau tulis 4 label sendiri dipisah tanda |.' },
      { Kolom: 'Wajib_Isi', Aturan_Pengisian: 'Isi TRUE jika wajib dijawab, atau FALSE jika opsional.' }
    ];

    writeSurveiTemplateWorkbook(
      rows,
      guideRows,
      'Survei_Karakter',
      'Panduan_Pengisian',
      'Template_Survei_Karakter_2027.xlsx'
    );
  }

  return {
    parseSoalFile: parseSoalFile,
    parseSurveiFile: parseSurveiFile,
    parseUsersExcel: parseUsersExcel,
    validateSoalRow: validateSoalRow,
    cleanMultilineText: cleanMultilineText,
    cleanOptionText: cleanOptionText,
    normalizeTipeSoal: normalizeTipeSoal,
    normalizeKunciSoal: normalizeKunciSoal,
    readFileAsDataUrl: readFileAsDataUrl,
    downloadTemplateSoal: downloadTemplateSoal,
    downloadTemplateSoalDocx: downloadTemplateSoalDocx,
    downloadTemplateSurvei: downloadTemplateSurvei,
    downloadTemplateSurveiKarakter: downloadTemplateSurveiKarakter
  };
})();
