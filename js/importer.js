/**
 * importer.js — Parser, Validator & Generator Template Excel (.xlsx) untuk Soal TKA, Survei Lingkungan, dan Pengguna.
 * Menghasilkan draf rapi, tervalidasi ketat, dan siap pratinjau sebelum disimpan batch ke Google Sheets.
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
    if (s.indexOf('KOMPLEKS') > -1 || s === 'MCMA' || s.indexOf('MULTI') > -1) return 'PG_Kompleks';
    if (s.indexOf('BENAR') > -1 || s === 'BS' || s === 'B/S') return 'Benar_Salah';
    if (s.indexOf('ISIAN') > -1 || s.indexOf('SINGKAT') > -1) return 'Isian_Singkat';
    return 'PG';
  }

  function normalizeKunciSoal(raw, tipe) {
    var s = cleanMultilineText(raw);
    if (!s) return '';
    if (tipe === 'Isian_Singkat') return s;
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
    var hasImg = !!(String(row.url_gambar_drive || '').trim() || String(row._imageBase64 || '').trim());
    var tipe = normalizeTipeSoal(row.tipe_soal);
    row.tipe_soal = tipe;

    if (tipe === 'Benar_Salah') {
      if (!String(row.opsi_a || '').trim()) row.opsi_a = 'Benar';
      if (!String(row.opsi_b || '').trim()) row.opsi_b = 'Salah';
    }

    row.kunci_jawaban = normalizeKunciSoal(row.kunci_jawaban, tipe);

    if (!String(row.pertanyaan_html || '').trim() && !hasImg) errs.push('Pertanyaan / gambar kosong');
    if (!String(row.kunci_jawaban || '').trim()) errs.push('Kunci jawaban kosong');
    if (['Bahasa Indonesia', 'Matematika'].indexOf(row.mapel) === -1) {
      errs.push('Mapel harus Bahasa Indonesia atau Matematika');
    }

    var optMap = {
      A: String(row.opsi_a || '').trim(),
      B: String(row.opsi_b || '').trim(),
      C: String(row.opsi_c || '').trim(),
      D: String(row.opsi_d || '').trim()
    };

    if (tipe === 'PG') {
      if (!optMap.A || !optMap.B) errs.push('Minimal opsi A dan B harus terisi');
      if (row.kunci_jawaban && ['A', 'B', 'C', 'D'].indexOf(row.kunci_jawaban) === -1) {
        errs.push('Kunci PG harus A, B, C, atau D');
      } else if (row.kunci_jawaban && !optMap[row.kunci_jawaban]) {
        errs.push('Opsi ' + row.kunci_jawaban + ' kosong tetapi dipilih sebagai kunci');
      }
    } else if (tipe === 'PG_Kompleks') {
      if (!optMap.A || !optMap.B) errs.push('Minimal opsi A dan B harus terisi');
      var ks = String(row.kunci_jawaban || '').split(',').filter(Boolean);
      if (row.kunci_jawaban && !ks.length) {
        errs.push('Format kunci PG Kompleks harus huruf A–D dipisah koma (mis. A,C)');
      } else {
        ks.forEach(function (k) {
          if (!optMap[k]) errs.push('Opsi ' + k + ' kosong tetapi tercantum di kunci');
        });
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

  function pickMainSheet(wb) {
    var names = wb.SheetNames || [];
    for (var i = 0; i < names.length; i++) {
      if (!/panduan|petunjuk|guide/i.test(names[i])) return wb.Sheets[names[i]];
    }
    return wb.Sheets[names[0]];
  }

  async function parseSoalFile(file, defaultMapel, defaultKategori) {
    var ext = extOf(file.name);
    if (['xlsx', 'xls', 'csv'].indexOf(ext) === -1) {
      throw new Error('Gunakan file Excel (.xlsx, .xls, atau .csv) sesuai Template Excel Soal.');
    }
    if (!window.XLSX) throw new Error('Pustaka SheetJS belum siap. Muat ulang halaman.');

    var buf = await file.arrayBuffer();
    var wb = window.XLSX.read(buf, { type: 'array' });
    var sheet = pickMainSheet(wb);
    var json = window.XLSX.utils.sheet_to_json(sheet, { defval: '' });

    var rawRows = [];
    json.forEach(function (r) {
      var mapelVal = String(r.mapel || r.Mapel || r.Mata_Pelajaran || defaultMapel || 'Bahasa Indonesia').trim();
      var imgUrl = normalizeDriveUrl(r.Link_Gambar_Opsional || r.Link_Gambar || r.url_gambar_drive || r.Gambar || r.gambar || '');
      var qTxt = cleanMultilineText(r.Pertanyaan || r.pertanyaan || r.pertanyaan_html || r.Soal || r.soal || '');
      var tipe = normalizeTipeSoal(r.Tipe_Soal || r.tipe_soal || r.Tipe || r.tipe || 'PG');
      var oA = cleanOptionText(r.Opsi_A || r.opsi_a || r.A || '', 'A');
      var oB = cleanOptionText(r.Opsi_B || r.opsi_b || r.B || '', 'B');
      var oC = cleanOptionText(r.Opsi_C || r.opsi_c || r.C || '', 'C');
      var oD = cleanOptionText(r.Opsi_D || r.opsi_d || r.D || '', 'D');
      var kunciRaw = String(r.Kunci_Jawaban !== undefined ? r.Kunci_Jawaban : (r.kunci_jawaban !== undefined ? r.kunci_jawaban : (r.Kunci !== undefined ? r.Kunci : (r.kunci || ''))));

      // Lewati baris yang seluruh kolom utamanya kosong
      if (!qTxt && !imgUrl && !oA && !oB && !kunciRaw.trim()) return;

      if (tipe === 'Benar_Salah') {
        if (!oA) oA = 'Benar';
        if (!oB) oB = 'Salah';
      }

      rawRows.push({
        mapel: /matematika/i.test(mapelVal) ? 'Matematika' : (/bahasa/i.test(mapelVal) ? 'Bahasa Indonesia' : mapelVal),
        kategori_paket: String(r.kategori_paket || r.Kategori || r.Paket || r.TryOut || defaultKategori || 'Umum').trim(),
        topik_kd: cleanMultilineText(r.Topik_Materi || r.topik_kd || r.Topik || r.KD || r.Materi || 'Umum') || 'Umum',
        tingkat_kesulitan: cleanMultilineText(r.Tingkat_Kesulitan || r.tingkat_kesulitan || r.Kesulitan || 'Sedang') || 'Sedang',
        tipe_soal: tipe,
        pertanyaan_html: qTxt || (imgUrl ? 'Perhatikan gambar soal berikut!' : ''),
        url_gambar_drive: imgUrl,
        opsi_a: oA,
        opsi_b: oB,
        opsi_c: oC,
        opsi_d: oD,
        kunci_jawaban: normalizeKunciSoal(kunciRaw, tipe),
        bobot_skor: Math.max(1, Number(r.Bobot || r.bobot_skor || r.Skor || 1) || 1),
        pembahasan: cleanMultilineText(r.Pembahasan || r.pembahasan || '')
      });
    });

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

  /**
   * Parser impor massal pertanyaan Survei Lingkungan Belajar (khusus Excel .xlsx / .xls / .csv).
   */
  async function parseSurveiFile(file) {
    var ext = extOf(file.name);
    if (['xlsx', 'xls', 'csv'].indexOf(ext) === -1) {
      throw new Error('Gunakan file Excel (.xlsx, .xls, atau .csv) sesuai Template Excel Survei.');
    }
    if (!window.XLSX) throw new Error('Pustaka SheetJS belum siap.');

    var buf = await file.arrayBuffer();
    var wb = window.XLSX.read(buf, { type: 'array' });
    var sheet = pickMainSheet(wb);
    var json = window.XLSX.utils.sheet_to_json(sheet, { defval: '' });
    var list = [];

    json.forEach(function (r, idx) {
      var teks = cleanMultilineText(r.Pertanyaan || r.teks_pertanyaan || r.pertanyaan || '');
      var dim = cleanMultilineText(r.Dimensi_Aspek || r.dimensi_aspek || r.Dimensi || 'Iklim Belajar') || 'Iklim Belajar';
      var tipe = normalizeTipeSurvei(r.Tipe_Pertanyaan || r.tipe_pertanyaan || r.Tipe || 'Skala_Penilaian');
      var opsiRaw = String(r.Opsi_Pilihan !== undefined ? r.Opsi_Pilihan : (r.opsi !== undefined ? r.opsi : (r.Opsi || ''))).trim();
      if (!teks && !opsiRaw) return;

      var optArr = opsiRaw ? opsiRaw.split('|').map(function (x) { return x.trim(); }).filter(Boolean) : [];
      var meta = tipe === 'Skala_Penilaian'
        ? { min: 1, max: optArr.length || 4, labels: optArr.length ? optArr : ['Sangat Tidak Setuju', 'Tidak Setuju', 'Setuju', 'Sangat Setuju'] }
        : (tipe === 'Isian'
            ? { placeholder: opsiRaw || 'Tulis jawaban Anda...' }
            : { options: optArr });

      var wajibRaw = r.Wajib_Isi !== undefined ? r.Wajib_Isi : (r.wajib_isi !== undefined ? r.wajib_isi : 'true');
      list.push({
        nomor_urut: Number(r.No || r.nomor_urut || (list.length + 1)) || (list.length + 1),
        dimensi_aspek: dim,
        tipe_pertanyaan: tipe,
        teks_pertanyaan: teks,
        opsi_atau_skala: meta,
        wajib_isi: String(wajibRaw).trim().toLowerCase() !== 'false' && String(wajibRaw).trim().toLowerCase() !== 'tidak'
      });
    });

    if (!list.length) {
      throw new Error('Tidak ditemukan pertanyaan survei pada file Excel tersebut.');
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
    var wb = window.XLSX.read(buf, { type: 'array' });
    var json = window.XLSX.utils.sheet_to_json(pickMainSheet(wb), { defval: '' });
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

  function downloadTemplateSoal(mapel, kategoriPaket) {
    if (!window.XLSX) return;
    var isMtk = /matematika/i.test(String(mapel || ''));
    var rows = isMtk
      ? [
          {
            No: 1, Tipe_Soal: 'PG', Topik_Materi: 'Operasi Hitung Bilangan', Tingkat_Kesulitan: 'Mudah',
            Pertanyaan: 'Ibu membeli 3 kotak pensil. Setiap kotak berisi 12 pensil.\nJika 8 pensil diberikan kepada adik, sisa pensil Ibu adalah...',
            Opsi_A: '24 pensil', Opsi_B: '28 pensil', Opsi_C: '30 pensil', Opsi_D: '36 pensil',
            Kunci_Jawaban: 'B', Bobot: 1, Pembahasan: 'Total pensil = 3 x 12 = 36. Sisa = 36 - 8 = 28 pensil.', Link_Gambar_Opsional: ''
          },
          {
            No: 2, Tipe_Soal: 'PG_Kompleks', Topik_Materi: 'Bangun Datar', Tingkat_Kesulitan: 'Sedang',
            Pertanyaan: 'Perhatikan sifat-sifat bangun datar Persegi dengan sisi 10 cm.\nPilih DUA pernyataan yang benar di bawah ini!',
            Opsi_A: 'Keliling persegi adalah 40 cm', Opsi_B: 'Luas persegi adalah 40 cm2', Opsi_C: 'Luas persegi adalah 100 cm2', Opsi_D: 'Memiliki 3 buah sisi sama panjang',
            Kunci_Jawaban: 'A,C', Bobot: 2, Pembahasan: 'Keliling = 4 x 10 = 40 cm dan Luas = 10 x 10 = 100 cm2.', Link_Gambar_Opsional: ''
          },
          {
            No: 3, Tipe_Soal: 'Benar_Salah', Topik_Materi: 'Pecahan & Desimal', Tingkat_Kesulitan: 'Mudah',
            Pertanyaan: 'Pernyataan: Nilai pecahan 3/4 sama dengan 75% atau 0,75.\nTentukan apakah pernyataan tersebut Benar atau Salah!',
            Opsi_A: 'Benar', Opsi_B: 'Salah', Opsi_C: '', Opsi_D: '',
            Kunci_Jawaban: 'A', Bobot: 1, Pembahasan: '3 dibagi 4 = 0,75 = 75/100 = 75%.', Link_Gambar_Opsional: ''
          },
          {
            No: 4, Tipe_Soal: 'Isian_Singkat', Topik_Materi: 'Rata-rata Data', Tingkat_Kesulitan: 'Sedang',
            Pertanyaan: 'Nilai ulangan Matematika Rina adalah 80, 90, 85, dan 85.\nBerapakah nilai rata-rata Rina? (Tulis angka saja)',
            Opsi_A: '', Opsi_B: '', Opsi_C: '', Opsi_D: '',
            Kunci_Jawaban: '85', Bobot: 2, Pembahasan: 'Jumlah = 340 dibagi 4 ulangan = 85.', Link_Gambar_Opsional: ''
          }
        ]
      : [
          {
            No: 1, Tipe_Soal: 'PG', Topik_Materi: 'Ide Pokok Paragraf', Tingkat_Kesulitan: 'Mudah',
            Pertanyaan: 'Bacalah paragraf berikut dengan saksama!\n"Setiap pagi sebelum pelajaran dimulai, siswa kelas 6 membaca buku cerita di pojok baca. Kebiasaan selama 15 menit ini melatih kelancaran membaca dan memperkaya kosakata siswa."\n\nIde pokok paragraf tersebut adalah...',
            Opsi_A: 'Bel masuk sekolah berbunyi pagi hari', Opsi_B: 'Manfaat kegiatan membaca 15 menit sebelum pelajaran', Opsi_C: 'Siswa kelas 6 wajib membeli buku cerita baru', Opsi_D: 'Pojok baca kelas harus selalu dikunci',
            Kunci_Jawaban: 'B', Bobot: 1, Pembahasan: 'Kalimat utama membahas dampak positif kebiasaan membaca 15 menit sebelum pelajaran.', Link_Gambar_Opsional: ''
          },
          {
            No: 2, Tipe_Soal: 'PG_Kompleks', Topik_Materi: 'Kalimat Efektif', Tingkat_Kesulitan: 'Sedang',
            Pertanyaan: 'Pilih DUA kalimat yang sudah ditulis secara efektif dan sesuai kaidah bahasa Indonesia baku!',
            Opsi_A: 'Para murid-murid sedang berbaris di lapangan.', Opsi_B: 'Peserta didik kelas 6 mengikuti simulasi dengan tertib.', Opsi_C: 'Agar supaya lulus ujian, kita harus rajin belajar.', Opsi_D: 'Ibu guru membagikan lembar pembahasan setelah ujian usai.',
            Kunci_Jawaban: 'B,D', Bobot: 2, Pembahasan: 'Kalimat A dan C tidak efektif karena pemborosan kata ("para murid-murid" dan "agar supaya").', Link_Gambar_Opsional: ''
          },
          {
            No: 3, Tipe_Soal: 'Benar_Salah', Topik_Materi: 'Ciri-ciri Pantun', Tingkat_Kesulitan: 'Mudah',
            Pertanyaan: 'Pernyataan: Pada pantun bersajak a-b-a-b, baris ke-1 dan ke-2 disebut sampiran, sedangkan baris ke-3 dan ke-4 merupakan isi pantun.\nApakah pernyataan ini Benar atau Salah?',
            Opsi_A: 'Benar', Opsi_B: 'Salah', Opsi_C: '', Opsi_D: '',
            Kunci_Jawaban: 'A', Bobot: 1, Pembahasan: 'Struktur baku pantun terdiri atas 2 baris sampiran dan 2 baris isi.', Link_Gambar_Opsional: ''
          },
          {
            No: 4, Tipe_Soal: 'Isian_Singkat', Topik_Materi: 'Sinonim & Makna Kata', Tingkat_Kesulitan: 'Mudah',
            Pertanyaan: 'Anton berlatih soal matematika dengan tekun agar meraih nilai terbaik.\nKata yang bermakna sama (sinonim) dengan kata "gigih" pada teks di atas adalah... (tulis satu kata)',
            Opsi_A: '', Opsi_B: '', Opsi_C: '', Opsi_D: '',
            Kunci_Jawaban: 'tekun', Bobot: 1, Pembahasan: 'Gigih memiliki persamaan arti dengan tekun atau rajin berusaha.', Link_Gambar_Opsional: ''
          }
        ];

    var guideRows = [
      { Kolom: 'Tipe_Soal', Aturan_Pengisian: 'Isi persis salah satu: PG | PG_Kompleks | Benar_Salah | Isian_Singkat' },
      { Kolom: 'Pertanyaan', Aturan_Pengisian: 'Gunakan Alt + Enter di Excel untuk membuat baris baru/paragraf agar teks bacaan tampil rapi di layar siswa.' },
      { Kolom: 'Opsi_A s/d Opsi_D', Aturan_Pengisian: 'Isi teks jawaban saja TANPA menulis awalan "A. " atau "B. ". Untuk Benar_Salah isi Opsi_A=Benar, Opsi_B=Salah. Untuk Isian_Singkat kosongkan.' },
      { Kolom: 'Kunci_Jawaban', Aturan_Pengisian: 'PG: A/B/C/D | PG_Kompleks: pisah koma mis. A,C | Benar_Salah: A (Benar) atau B (Salah) | Isian_Singkat: tulis kata/angka jawaban.' },
      { Kolom: 'Link_Gambar_Opsional', Aturan_Pengisian: 'Boleh dikosongkan dulu di Excel! Setelah Excel diunggah, di tabel Pratinjau Anda bisa langsung klik "+ Gambar" atau tekan Ctrl+V untuk menempel screenshot.' }
    ];

    var ws = window.XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [
      { wch: 5 }, { wch: 15 }, { wch: 24 }, { wch: 16 },
      { wch: 52 }, { wch: 26 }, { wch: 26 }, { wch: 26 }, { wch: 26 },
      { wch: 14 }, { wch: 8 }, { wch: 38 }, { wch: 24 }
    ];
    var wsGuide = window.XLSX.utils.json_to_sheet(guideRows);
    wsGuide['!cols'] = [{ wch: 22 }, { wch: 95 }];

    var wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Soal_TKA');
    window.XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan_Pengisian');
    var label = String(kategoriPaket || (isMtk ? 'Matematika' : 'Bahasa_Indonesia')).replace(/[^A-Za-z0-9]+/g, '_');
    window.XLSX.writeFile(wb, 'Template_Soal_' + label + '.xlsx');
  }

  function downloadTemplateSurvei() {
    if (!window.XLSX) return;
    var rows = [
      {
        No: 1, Dimensi_Aspek: 'Iklim Keamanan Sekolah', Tipe_Pertanyaan: 'Skala_Penilaian',
        Pertanyaan: 'Saya merasa aman, nyaman, dan dihargai selama berada di sekolah.',
        Opsi_Pilihan: 'Sangat Tidak Setuju|Tidak Setuju|Setuju|Sangat Setuju', Wajib_Isi: 'TRUE'
      },
      {
        No: 2, Dimensi_Aspek: 'Fasilitas Belajar', Tipe_Pertanyaan: 'PG',
        Pertanyaan: 'Bagaimana kondisi perangkat komputer atau HP saat digunakan untuk simulasi TKA?',
        Opsi_Pilihan: 'Sangat Baik|Baik|Cukup|Perlu Perbaikan', Wajib_Isi: 'TRUE'
      },
      {
        No: 3, Dimensi_Aspek: 'Dukungan Pembelajaran', Tipe_Pertanyaan: 'PG_Kompleks',
        Pertanyaan: 'Kegiatan belajar apa saja yang paling membantu Anda memahami materi? (Pilih boleh lebih dari satu)',
        Opsi_Pilihan: 'Tryout CBT berkala|Diskusi kelompok kelas|Literasi pagi 15 menit|Pembahasan soal bersama guru', Wajib_Isi: 'TRUE'
      },
      {
        No: 4, Dimensi_Aspek: 'Saran & Masukan', Tipe_Pertanyaan: 'Isian',
        Pertanyaan: 'Tuliskan harapan atau saran Anda agar suasana belajar di sekolah semakin menyenangkan:',
        Opsi_Pilihan: 'Tulis saran Anda di sini...', Wajib_Isi: 'FALSE'
      }
    ];
    var guideRows = [
      { Kolom: 'Tipe_Pertanyaan', Aturan_Pengisian: 'Isi salah satu: Skala_Penilaian | PG | PG_Kompleks | Isian' },
      { Kolom: 'Opsi_Pilihan', Aturan_Pengisian: 'Pisahkan tiap pilihan jawaban dengan garis tegak (|), misal: Sangat Baik|Baik|Cukup|Kurang. Untuk Isian tulis teks placeholder.' },
      { Kolom: 'Wajib_Isi', Aturan_Pengisian: 'Isi TRUE jika responden wajib menjawab, atau FALSE jika boleh dikosongkan.' }
    ];

    var ws = window.XLSX.utils.json_to_sheet(rows);
    ws['!cols'] = [{ wch: 5 }, { wch: 24 }, { wch: 18 }, { wch: 54 }, { wch: 48 }, { wch: 10 }];
    var wsGuide = window.XLSX.utils.json_to_sheet(guideRows);
    wsGuide['!cols'] = [{ wch: 20 }, { wch: 90 }];

    var wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, 'Pertanyaan_Survei');
    window.XLSX.utils.book_append_sheet(wb, wsGuide, 'Panduan_Pengisian');
    window.XLSX.writeFile(wb, 'Template_Survei_Lingkungan_2027.xlsx');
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
    downloadTemplateSurvei: downloadTemplateSurvei
  };
})();
