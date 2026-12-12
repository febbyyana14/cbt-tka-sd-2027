/**
 * importer.js — Parser & Validator Client-Side untuk Excel (.xlsx), Word (.docx), dan PDF (.pdf).
 * Menghasilkan daftar draf siap pratinjau + penandaan error baris sebelum disimpan batch ke Google Sheets.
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

  async function extractRawTextFromDocx(file) {
    if (!window.mammoth) throw new Error('Pustaka Mammoth.js belum siap.');
    var buf = await file.arrayBuffer();
    var res = await window.mammoth.extractRawText({ arrayBuffer: buf });
    return res.value || '';
  }

  async function extractDocxWithImages(file) {
    if (!window.mammoth) throw new Error('Pustaka Mammoth.js belum siap.');
    var buf = await file.arrayBuffer();
    var images = [];
    var options = {
      convertImage: window.mammoth.images.imgElement(function (image) {
        return image.read('base64').then(function (b64) {
          var idx = images.length;
          images.push({
            base64: 'data:' + (image.contentType || 'image/png') + ';base64,' + b64,
            mimeType: image.contentType || 'image/png',
            filename: 'word_img_' + (idx + 1) + '.png'
          });
          return { src: 'IMG_TOKEN_' + idx };
        });
      })
    };
    var res = await window.mammoth.convertToHtml({ arrayBuffer: buf }, options);
    var div = document.createElement('div');
    div.innerHTML = res.value || '';
    div.querySelectorAll('img').forEach(function (img) {
      var src = img.getAttribute('src') || '';
      var marker = document.createTextNode('\n[[' + src + ']]\n');
      img.parentNode.replaceChild(marker, img);
    });
    div.querySelectorAll('p, li, tr, br, h1, h2, h3, h4').forEach(function (el) {
      el.appendChild(document.createTextNode('\n'));
    });
    return { text: div.textContent || '', images: images };
  }

  async function extractRawTextFromPdf(file) {
    if (!window.pdfjsLib) throw new Error('Pustaka PDF.js belum siap.');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    var buf = await file.arrayBuffer();
    var pdf = await window.pdfjsLib.getDocument({ data: buf }).promise;
    var pages = [];
    for (var p = 1; p <= pdf.numPages; p++) {
      var page = await pdf.getPage(p);
      var tc = await page.getTextContent();
      var lines = [];
      var curLine = '';
      var lastY = null;
      tc.items.forEach(function (it) {
        var y = (it.transform && it.transform.length >= 6) ? it.transform[5] : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) {
          if (curLine.trim()) lines.push(curLine.trim());
          curLine = '';
        }
        curLine += it.str + (it.hasEOL ? '\n' : ' ');
        if (y !== null) lastY = y;
      });
      if (curLine.trim()) lines.push(curLine.trim());
      pages.push(lines.join('\n'));
    }
    return pages.join('\n');
  }

  function normalizeTipeSoal(raw) {
    var s = String(raw || 'PG').trim().toUpperCase();
    if (s.indexOf('KOMPLEKS') > -1 || s === 'MCMA') return 'PG_Kompleks';
    if (s.indexOf('BENAR') > -1 || s === 'BS') return 'Benar_Salah';
    if (s.indexOf('ISIAN') > -1) return 'Isian_Singkat';
    return 'PG';
  }

  function validateSoalRow(row, idx) {
    var errs = [];
    var hasImg = !!(String(row.url_gambar_drive || '').trim() || String(row._imageBase64 || '').trim());
    if (!String(row.pertanyaan_html || '').trim() && !hasImg) errs.push('Pertanyaan / gambar kosong');
    if (!String(row.kunci_jawaban || '').trim()) errs.push('Kunci jawaban kosong');
    if (row.tipe_soal === 'PG' || row.tipe_soal === 'PG_Kompleks') {
      if (!String(row.opsi_a || '').trim() || !String(row.opsi_b || '').trim()) {
        errs.push('Minimal opsi A dan B harus terisi');
      }
    }
    if (['Bahasa Indonesia', 'Matematika'].indexOf(row.mapel) === -1) {
      errs.push('Mapel harus Bahasa Indonesia atau Matematika');
    }
    return {
      rowNum: idx + 1,
      valid: errs.length === 0,
      errors: errs,
      data: row
    };
  }

  /**
   * Parsing teks terstruktur dari Word (.docx) atau PDF (.pdf) berpola:
   * 1. [Mapel: Bahasa Indonesia] [Tipe: PG] [Topik: Ide Pokok] [Kategori: Try Out Bahasa Indonesia 1]
   * Pertanyaan... (dan gambar bila ada di Word)
   * A. ... B. ... C. ... D. ...
   * Kunci: B
   * Pembahasan: ...
   */
  function parseTextBlocksToSoal(text, defaultMapel, defaultKategori, docxImages) {
    var normalized = String(text || '').replace(/\r/g, '\n');
    var blocks = normalized.split(/(?:^|\n)\s*(?=\d{1,3}[\.\)]\s+)/g).map(function (b) { return b.trim(); }).filter(Boolean);
    var rows = [];
    docxImages = docxImages || [];

    blocks.forEach(function (blk) {
      var mapelMatch = blk.match(/\[Mapel:\s*([^\]]+)\]/i);
      var tipeMatch = blk.match(/\[Tipe:\s*([^\]]+)\]/i);
      var topikMatch = blk.match(/\[Topik:\s*([^\]]+)\]/i);
      var katMatch = blk.match(/\[(?:Kategori|Paket|TryOut):\s*([^\]]+)\]/i);
      var kunciMatch = blk.match(/(?:Kunci|Jawaban)\s*:\s*([^\n]+)/i);
      var bahasMatch = blk.match(/Pembahasan\s*:\s*([^\n]+)/i);
      var imgMatch = blk.match(/\[\[IMG_TOKEN_(\d+)\]\]/);

      var optA = (blk.match(/(?:^|\s)A[\.\)]\s*([^\n]+?)(?=\s+B[\.\)]|\n|$)/i) || [])[1] || '';
      var optB = (blk.match(/(?:^|\s)B[\.\)]\s*([^\n]+?)(?=\s+C[\.\)]|\n|$)/i) || [])[1] || '';
      var optC = (blk.match(/(?:^|\s)C[\.\)]\s*([^\n]+?)(?=\s+D[\.\)]|\n|$)/i) || [])[1] || '';
      var optD = (blk.match(/(?:^|\s)D[\.\)]\s*([^\n]+?)(?=\s+(?:Kunci|Jawaban|Pembahasan)\s*:|\n|$)/i) || [])[1] || '';

      var qClean = blk
        .replace(/^\d{1,3}[\.\)]\s*/, '')
        .replace(/\[(?:Mapel|Tipe|Topik|Kategori|Paket|TryOut):[^\]]+\]/gi, '')
        .replace(/\[\[IMG_TOKEN_\d+\]\]/g, '')
        .replace(/(?:^|\s)[A-D][\.\)]\s*[^\n]+/gi, '')
        .replace(/(?:Kunci|Jawaban)\s*:[^\n]+/gi, '')
        .replace(/Pembahasan\s*:[^\n]+/gi, '')
        .trim();

      var imgObj = (imgMatch && docxImages[Number(imgMatch[1])]) ? docxImages[Number(imgMatch[1])] : null;
      if (!qClean && !optA && !imgObj) return;
      var mapelRaw = mapelMatch ? mapelMatch[1].trim() : (defaultMapel || 'Bahasa Indonesia');
      var mapel = /matematika/i.test(mapelRaw) ? 'Matematika' : 'Bahasa Indonesia';

      rows.push({
        mapel: mapel,
        kategori_paket: katMatch ? katMatch[1].trim() : (defaultKategori || 'Umum'),
        topik_kd: topikMatch ? topikMatch[1].trim() : 'Umum',
        tingkat_kesulitan: 'Sedang',
        tipe_soal: normalizeTipeSoal(tipeMatch ? tipeMatch[1] : 'PG'),
        pertanyaan_html: qClean || (imgObj ? 'Perhatikan gambar soal berikut!' : ''),
        url_gambar_drive: '',
        _imageBase64: imgObj ? imgObj.base64 : '',
        _imageMime: imgObj ? imgObj.mimeType : '',
        _imageName: imgObj ? imgObj.filename : '',
        opsi_a: optA.trim(),
        opsi_b: optB.trim(),
        opsi_c: optC.trim(),
        opsi_d: optD.trim(),
        kunci_jawaban: kunciMatch ? kunciMatch[1].trim().toUpperCase() : '',
        bobot_skor: 1,
        pembahasan: bahasMatch ? bahasMatch[1].trim() : ''
      });
    });

    return rows;
  }

  function readFileAsDataUrl(file) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Gagal membaca file ' + file.name)); };
      reader.readAsDataURL(file);
    });
  }

  async function parseImageFiles(files, defaultMapel, defaultKategori) {
    var arr = Array.from(files || []).sort(function (a, b) {
      return a.name.localeCompare(b.name, undefined, { numeric: true });
    });
    var rows = [];
    for (var i = 0; i < arr.length; i++) {
      var f = arr[i];
      var dataUrl = await readFileAsDataUrl(f);
      rows.push({
        mapel: defaultMapel || 'Bahasa Indonesia',
        kategori_paket: defaultKategori || 'Umum',
        topik_kd: 'Soal Gambar',
        tingkat_kesulitan: 'Sedang',
        tipe_soal: 'PG',
        pertanyaan_html: 'Perhatikan gambar soal berikut! (' + f.name.replace(/\.[^.]+$/, '') + ')',
        url_gambar_drive: '',
        _imageBase64: dataUrl,
        _imageMime: f.type || 'image/png',
        _imageName: f.name,
        opsi_a: 'Pilihan A',
        opsi_b: 'Pilihan B',
        opsi_c: 'Pilihan C',
        opsi_d: 'Pilihan D',
        kunci_jawaban: '',
        bobot_skor: 1,
        pembahasan: ''
      });
    }
    return rows.map(validateSoalRow);
  }

  async function parseSoalFile(file, defaultMapel, defaultKategori) {
    var ext = extOf(file.name);
    var rawRows = [];

    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
      if (!window.XLSX) throw new Error('Pustaka SheetJS belum siap.');
      var buf = await file.arrayBuffer();
      var wb = window.XLSX.read(buf, { type: 'array' });
      var sheet = wb.Sheets[wb.SheetNames[0]];
      var json = window.XLSX.utils.sheet_to_json(sheet, { defval: '' });
      rawRows = json.map(function (r) {
        var mapelVal = String(r.mapel || r.Mapel || defaultMapel || 'Bahasa Indonesia').trim();
        var imgUrl = normalizeDriveUrl(r.url_gambar_drive || r.Gambar || r.gambar || '');
        var qTxt = String(r.pertanyaan_html || r.pertanyaan || r.Pertanyaan || r.Soal || '');
        return {
          mapel: /matematika/i.test(mapelVal) ? 'Matematika' : (/bahasa/i.test(mapelVal) ? 'Bahasa Indonesia' : mapelVal),
          kategori_paket: String(r.kategori_paket || r.Kategori || r.Paket || r.TryOut || defaultKategori || 'Umum').trim(),
          topik_kd: String(r.topik_kd || r.Topik || r.KD || 'Umum'),
          tingkat_kesulitan: String(r.tingkat_kesulitan || r.Kesulitan || 'Sedang'),
          tipe_soal: normalizeTipeSoal(r.tipe_soal || r.Tipe || 'PG'),
          pertanyaan_html: qTxt || (imgUrl ? 'Perhatikan gambar soal berikut!' : ''),
          url_gambar_drive: imgUrl,
          opsi_a: String(r.opsi_a || r.Opsi_A || r.A || ''),
          opsi_b: String(r.opsi_b || r.Opsi_B || r.B || ''),
          opsi_c: String(r.opsi_c || r.Opsi_C || r.C || ''),
          opsi_d: String(r.opsi_d || r.Opsi_D || r.D || ''),
          kunci_jawaban: String(r.kunci_jawaban || r.Kunci || '').trim().toUpperCase(),
          bobot_skor: Number(r.bobot_skor || r.Bobot || 1),
          pembahasan: String(r.pembahasan || r.Pembahasan || '')
        };
      });
    } else if (ext === 'docx') {
      var docRes = await extractDocxWithImages(file);
      rawRows = parseTextBlocksToSoal(docRes.text, defaultMapel, defaultKategori, docRes.images);
    } else if (ext === 'pdf') {
      var pdfText = await extractRawTextFromPdf(file);
      rawRows = parseTextBlocksToSoal(pdfText, defaultMapel, defaultKategori, []);
    } else if (['png', 'jpg', 'jpeg', 'webp'].indexOf(ext) > -1) {
      return parseImageFiles([file], defaultMapel, defaultKategori);
    } else {
      throw new Error('Format file tidak didukung. Gunakan .xlsx, .docx, .pdf, atau gambar (.jpg/.png)');
    }

    return rawRows.map(validateSoalRow);
  }

  /**
   * Parser impor massal pertanyaan Survei Lingkungan Belajar (Excel, Word, PDF).
   */
  async function parseSurveiFile(file) {
    var ext = extOf(file.name);
    var list = [];

    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') {
      if (!window.XLSX) throw new Error('Pustaka SheetJS belum siap.');
      var buf = await file.arrayBuffer();
      var wb = window.XLSX.read(buf, { type: 'array' });
      var json = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      list = json.map(function (r, idx) {
        var tipe = String(r.tipe_pertanyaan || r.Tipe || 'Skala_Penilaian').trim();
        var opsiRaw = String(r.opsi || r.Opsi || '').trim();
        var meta = tipe === 'Skala_Penilaian'
          ? { min: 1, max: 4, labels: opsiRaw ? opsiRaw.split('|') : ['Sangat Tidak Setuju', 'Tidak Setuju', 'Setuju', 'Sangat Setuju'] }
          : (tipe === 'Isian' ? { placeholder: opsiRaw || 'Tulis jawaban Anda...' } : { options: opsiRaw ? opsiRaw.split('|').map(function (x) { return x.trim(); }) : ['Opsi 1', 'Opsi 2'] });

        return {
          nomor_urut: Number(r.nomor_urut || r.No || (idx + 1)),
          dimensi_aspek: String(r.dimensi_aspek || r.Dimensi || 'Iklim Belajar'),
          tipe_pertanyaan: tipe,
          teks_pertanyaan: String(r.teks_pertanyaan || r.Pertanyaan || '').trim(),
          opsi_atau_skala: meta,
          wajib_isi: String(r.wajib_isi || 'true').toLowerCase() !== 'false'
        };
      });
    } else {
      var rawText = ext === 'docx' ? await extractRawTextFromDocx(file) : await extractRawTextFromPdf(file);
      var lines = rawText.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
      lines.forEach(function (line, idx) {
        var cleaned = line.replace(/^\d+[\.\)]\s*/, '');
        if (cleaned.length < 6) return;
        list.push({
          nomor_urut: idx + 1,
          dimensi_aspek: 'Lingkungan Belajar',
          tipe_pertanyaan: 'Skala_Penilaian',
          teks_pertanyaan: cleaned,
          opsi_atau_skala: { min: 1, max: 4, labels: ['Sangat Tidak Setuju', 'Tidak Setuju', 'Setuju', 'Sangat Setuju'] },
          wajib_isi: true
        });
      });
    }

    return list.map(function (q, idx) {
      var errs = [];
      if (!q.teks_pertanyaan) errs.push('Teks pertanyaan kosong');
      if (['PG', 'PG_Kompleks', 'Skala_Penilaian', 'Isian'].indexOf(q.tipe_pertanyaan) === -1) {
        errs.push('Tipe harus PG / PG_Kompleks / Skala_Penilaian / Isian');
      }
      return { rowNum: idx + 1, valid: errs.length === 0, errors: errs, data: q };
    });
  }

  async function parseUsersExcel(file) {
    if (!window.XLSX) throw new Error('Pustaka SheetJS belum siap.');
    var buf = await file.arrayBuffer();
    var wb = window.XLSX.read(buf, { type: 'array' });
    var json = window.XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
    return json.map(function (r) {
      return {
        username_nisn: String(r.username_nisn || r.NISN || r.Username || '').trim(),
        nama_lengkap: String(r.nama_lengkap || r.Nama || '').trim(),
        peran: String(r.peran || r.Role || 'Siswa').trim(),
        kelas_rombel: String(r.kelas_rombel || r.Kelas || '').trim(),
        id_sekolah: String(r.id_sekolah || r.ID_Sekolah || '').trim(),
        nama_sekolah: String(r.nama_sekolah || r.Sekolah || r.Nama_Sekolah || '').trim()
      };
    }).filter(function (u) { return u.username_nisn && u.nama_lengkap; });
  }

  function downloadTemplateSoal() {
    if (!window.XLSX) return;
    var rows = [
      {
        mapel: 'Bahasa Indonesia', kategori_paket: 'Try Out Bahasa Indonesia 1', topik_kd: 'Ide Pokok', tingkat_kesulitan: 'Mudah', tipe_soal: 'PG',
        pertanyaan_html: 'Contoh soal literasi Bahasa Indonesia...', url_gambar_drive: '', opsi_a: 'Pilihan A', opsi_b: 'Pilihan B',
        opsi_c: 'Pilihan C', opsi_d: 'Pilihan D', kunci_jawaban: 'B', bobot_skor: 1, pembahasan: 'Penjelasan jawaban B'
      },
      {
        mapel: 'Matematika', kategori_paket: 'Prediksi TKA Matematika 1', topik_kd: 'Bilangan Bulat', tingkat_kesulitan: 'Sedang', tipe_soal: 'PG',
        pertanyaan_html: 'Berapakah hasil 15 x 4 + 10?', url_gambar_drive: '', opsi_a: '60', opsi_b: '70',
        opsi_c: '75', opsi_d: '80', kunci_jawaban: 'B', bobot_skor: 1, pembahasan: '15 x 4 = 60, + 10 = 70'
      }
    ];
    var ws = window.XLSX.utils.json_to_sheet(rows);
    var wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Template_Soal_TKA');
    window.XLSX.writeFile(wb, 'Template_Import_Bank_Soal_TKA_SD_2027.xlsx');
  }

  function downloadTemplateSurvei() {
    if (!window.XLSX) return;
    var rows = [
      { nomor_urut: 1, dimensi_aspek: 'Iklim Keamanan', tipe_pertanyaan: 'Skala_Penilaian', teks_pertanyaan: 'Saya merasa nyaman belajar di kelas.', opsi: 'Sangat Tidak Setuju|Tidak Setuju|Setuju|Sangat Setuju', wajib_isi: 'true' },
      { nomor_urut: 2, dimensi_aspek: 'Fasilitas', tipe_pertanyaan: 'PG', teks_pertanyaan: 'Apakah komputer ujian berfungsi baik?', opsi: 'Sangat Baik|Baik|Cukup|Kurang', wajib_isi: 'true' }
    ];
    var ws = window.XLSX.utils.json_to_sheet(rows);
    var wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Template_Survei');
    window.XLSX.writeFile(wb, 'Template_Import_Survei_Lingkungan_2027.xlsx');
  }

  return {
    parseSoalFile: parseSoalFile,
    parseImageFiles: parseImageFiles,
    parseSurveiFile: parseSurveiFile,
    parseUsersExcel: parseUsersExcel,
    validateSoalRow: validateSoalRow,
    readFileAsDataUrl: readFileAsDataUrl,
    downloadTemplateSoal: downloadTemplateSoal,
    downloadTemplateSurvei: downloadTemplateSurvei
  };
})();
