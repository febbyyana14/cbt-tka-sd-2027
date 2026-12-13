/**
 * exporter.js — Generator Laporan Excel (.xlsx) & PDF (.pdf) terpisah untuk Modul Ujian TKA dan Modul Survei Lingkungan Belajar.
 */
window.ReportExporter = (function () {
  function exportExcel(filename, sheetName, rows) {
    if (!window.XLSX) { alert('Pustaka Excel belum dimuat.'); return; }
    var ws = window.XLSX.utils.json_to_sheet(rows);
    var wb = window.XLSX.utils.book_new();
    window.XLSX.utils.book_append_sheet(wb, ws, sheetName || 'Laporan');
    window.XLSX.writeFile(wb, filename);
  }

  function exportPdfTable(filename, title, subtitle, headers, bodyRows) {
    if (!window.jspdf || !window.jspdf.jsPDF) { alert('Pustaka PDF belum dimuat.'); return; }
    var doc = new window.jspdf.jsPDF('p', 'mm', 'a4');
    doc.setFontSize(14);
    doc.setTextColor(15, 39, 92);
    doc.text(String(title || 'Laporan'), 14, 18);

    doc.setFontSize(10);
    doc.setTextColor(71, 85, 105);
    doc.text(String(subtitle || ''), 14, 25);

    doc.autoTable({
      startY: 31,
      head: [headers],
      body: bodyRows,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [15, 39, 92], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 248, 253] }
    });

    doc.save(filename);
  }

  function fmtWaktu(iso) {
    if (!iso) return '-';
    try {
      return new Date(iso).toLocaleString('id-ID', {
        day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit'
      });
    } catch (e) { return String(iso).slice(0, 16); }
  }

  function fmtDur(detik) {
    var d = Number(detik || 0);
    if (!d) return '-';
    var m = Math.floor(d / 60);
    var s = d % 60;
    return m + ' mnt ' + (s ? (s + ' dtk') : '');
  }

  function exportTkaResultsExcel(results, schoolName) {
    var rows = (results || []).map(function (r, idx) {
      return {
        No: idx + 1,
        Nama_Siswa: r.nama_siswa,
        Kelas: r.kelas_rombel,
        Paket_Ujian: r.nama_paket,
        Mata_Pelajaran: r.mapel,
        Percobaan_Ke: r.percobaan_ke || 1,
        Skor_Akhir: r.skor_akhir,
        Benar: r.jumlah_benar,
        Salah: r.jumlah_salah,
        Waktu_Mulai: fmtWaktu(r.waktu_mulai),
        Waktu_Selesai: fmtWaktu(r.waktu_submit),
        Durasi_Pengerjaan: fmtDur(r.durasi_detik)
      };
    });
    exportExcel('Rekap_Nilai_TKA_' + (schoolName || 'SD').replace(/\s+/g, '_') + '.xlsx', 'Rekap_Nilai_TKA', rows);
  }

  function exportTkaResultsPdf(results, schoolName) {
    var headers = ['No', 'Nama Siswa', 'Kelas', 'Paket', 'Perc.', 'Skor', 'B / S', 'Mulai - Selesai', 'Durasi'];
    var body = (results || []).map(function (r, idx) {
      return [
        idx + 1,
        r.nama_siswa,
        r.kelas_rombel || '-',
        r.nama_paket,
        '#' + (r.percobaan_ke || 1),
        r.skor_akhir,
        r.jumlah_benar + ' / ' + r.jumlah_salah,
        fmtWaktu(r.waktu_mulai) + ' -> ' + fmtWaktu(r.waktu_submit),
        fmtDur(r.durasi_detik)
      ];
    });
    exportPdfTable(
      'Laporan_Nilai_TKA_SD_2027.pdf',
      'Laporan Rekapitulasi Nilai CBT TKA SD 2027',
      (schoolName || 'Sekolah Dasar') + ' • Dicetak: ' + new Date().toLocaleString('id-ID'),
      headers,
      body
    );
  }

  function formatDistReadable(q) {
    if (q.tipe_pertanyaan === 'Isian') {
      return (q.isian || []).slice(0, 5).map(function (x) { return '- ' + x.jawaban; }).join(' | ') || 'Belum ada isian';
    }
    var labels = (q.opsi_atau_skala && q.opsi_atau_skala.labels) || [];
    var d = q.distribusi || {};
    var keys = Object.keys(d);
    if (!keys.length) return '-';
    return keys.map(function (k) {
      var lbl = (q.tipe_pertanyaan === 'Skala_Penilaian' && labels[Number(k) - 1]) ? (k + ' (' + labels[Number(k) - 1] + ')') : k;
      return lbl + ': ' + d[k];
    }).join(', ');
  }

  function exportSurveyAnalyticsExcel(analytics) {
    if (!window.XLSX) { alert('Pustaka Excel belum dimuat.'); return; }
    var raporRows = (analytics.dimensiSummary || []).map(function (d, idx) {
      return {
        No: idx + 1,
        Dimensi_atau_Indikator: d.dimensi,
        Jumlah_Butir: d.jumlah_butir || '-',
        Rata_Rata_Efektif: d.rata_rata,
        Indeks_Capaian_0_100: d.indeks !== undefined ? d.indeks : Math.round((Number(d.rata_rata || 0) / 4) * 100),
        Kategori: d.kategori || '-',
        Rekomendasi_Tindak_Lanjut: d.rekomendasi || '-'
      };
    });
    var qRows = (analytics.pertanyaan || []).map(function (q) {
      return {
        No: q.nomor_urut,
        Dimensi_atau_Indikator: q.dimensi_aspek,
        Tipe: q.tipe_pertanyaan,
        Arah_Skor: q.arah_skor || 'Positif',
        Pertanyaan: q.teks_pertanyaan,
        Total_Respon: q.total_respon,
        Rata_Rata_Skala: q.rata_rata_skala !== null ? q.rata_rata_skala : '-',
        Indeks_Butir: q.indeks_rapor !== null && q.indeks_rapor !== undefined ? q.indeks_rapor : '-',
        Ringkasan_Distribusi: formatDistReadable(q)
      };
    });
    var wb = window.XLSX.utils.book_new();
    if (raporRows.length) {
      var wsRapor = window.XLSX.utils.json_to_sheet(raporRows);
      wsRapor['!cols'] = [{ wch: 5 }, { wch: 30 }, { wch: 12 }, { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 64 }];
      window.XLSX.utils.book_append_sheet(wb, wsRapor, 'Ringkasan_Dimensi');
    }
    var wsDetail = window.XLSX.utils.json_to_sheet(qRows);
    wsDetail['!cols'] = [{ wch: 5 }, { wch: 28 }, { wch: 16 }, { wch: 10 }, { wch: 52 }, { wch: 12 }, { wch: 14 }, { wch: 12 }, { wch: 48 }];
    window.XLSX.utils.book_append_sheet(wb, wsDetail, 'Rincian_Per_Butir');
    window.XLSX.writeFile(wb, 'Laporan_Survei_Karakter_Lingkungan_2027.xlsx');
  }

  function exportSurveyAnalyticsPdf(analytics, schoolName) {
    if (!window.jspdf || !window.jspdf.jsPDF) { alert('Pustaka PDF belum dimuat.'); return; }
    var doc = new window.jspdf.jsPDF('p', 'mm', 'a4');
    var s = analytics.survei || {};

    doc.setFontSize(14);
    doc.setTextColor(15, 39, 92);
    doc.text('Laporan Survei Lingkungan, Karakter & Rapor Pendidikan', 14, 18);

    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text((schoolName || 'Sekolah Dasar') + ' • ' + (s.judul_survei || '') + ' • Responden Selesai: ' + (s.total_responden_selesai || 0), 14, 25);

    var curY = 31;
    var dims = analytics.dimensiSummary || [];
    if (dims.length) {
      doc.autoTable({
        startY: curY,
        head: [['Dimensi / Indikator', 'Butir', 'Skor', 'Indeks', 'Kategori', 'Rekomendasi Tindak Lanjut']],
        body: dims.map(function (d) {
          var idxVal = d.indeks !== undefined ? d.indeks : Math.round((Number(d.rata_rata || 0) / 4) * 100);
          return [d.dimensi, d.jumlah_butir || '-', d.rata_rata, idxVal + '/100', d.kategori || '-', d.rekomendasi || '-'];
        }),
        styles: { fontSize: 8.5, cellPadding: 2.5 },
        headStyles: { fillColor: [15, 39, 92], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [245, 248, 253] }
      });
      curY = (doc.lastAutoTable && doc.lastAutoTable.finalY ? doc.lastAutoTable.finalY + 8 : curY + 40);
    }

    var body = (analytics.pertanyaan || []).map(function (q) {
      var ringkas = q.rata_rata_skala !== null
        ? ('Skala: ' + q.rata_rata_skala + (q.indeks_rapor !== null ? (' (Indeks ' + q.indeks_rapor + ')') : ''))
        : formatDistReadable(q);
      return [q.nomor_urut, q.dimensi_aspek, q.teks_pertanyaan, q.total_respon, ringkas];
    });
    doc.autoTable({
      startY: curY,
      head: [['No', 'Dimensi / Indikator', 'Butir Pertanyaan', 'Respon', 'Hasil / Distribusi']],
      body: body,
      styles: { fontSize: 8, cellPadding: 2.5 },
      headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] }
    });

    doc.save('Laporan_Survei_Karakter_Lingkungan_2027.pdf');
  }

  function exportPasswordSlipsPdf(slips, schoolName, title, opts) {
    var list = Array.isArray(slips) ? slips : [];
    var noForce = (opts && opts.noForceChange !== undefined)
      ? !!opts.noForceChange
      : (list.length > 0 && list.every(function (s) { return s.wajib_ganti_sandi === false || s.peran === 'Siswa'; }));
    var headers = ['No', 'Username / NISN', 'Nama Lengkap', 'Kelas', noForce ? 'Kata Sandi Login' : 'Sandi Sementara (Sekali Pakai)'];
    var body = list.map(function (s, idx) {
      return [idx + 1, s.username_nisn, s.nama_lengkap, s.kelas_rombel || '-', s.oneTimeTempPassword || s.temp_password];
    });
    exportPdfTable(
      noForce ? 'Kartu_Login_Siswa_CBT_TKA_2027.pdf' : 'Slip_Sandi_Sementara_CBT_TKA_2027.pdf',
      title || (noForce ? 'Kartu Akses Login Siswa CBT TKA SD' : 'Slip Kata Sandi Sementara (Wajib Ganti Saat Login Pertama)'),
      (schoolName || 'CBT TKA SD 2027') + (noForce ? ' • Kartu login resmi - siswa dapat langsung masuk tanpa ganti sandi' : ' • Rahasia - Segera bagikan kepada pengguna terkait'),
      headers,
      body
    );
  }

  function downloadJson(filename, obj) {
    var blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
  }

  function htmlToPlainLines(raw) {
    var s = String(raw === undefined || raw === null ? '' : raw)
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
      .replace(/<li\b[^>]*>/gi, '• ')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'");
    var lines = s.split(/\r?\n/).map(function (l) { return l.replace(/\s+/g, ' ').trim(); }).filter(Boolean);
    return lines.length ? lines : [''];
  }

  function xmlDocxEsc(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function docxPara(text, opts) {
    var o = opts || {};
    var sz = o.sizeHalfPt || 21;
    var color = o.color || '0F172A';
    var bold = o.bold ? '<w:b/>' : '';
    var italic = o.italic ? '<w:i/>' : '';
    var before = o.before !== undefined ? o.before : 40;
    var after = o.after !== undefined ? o.after : 60;
    var left = o.left ? (' w:left="' + o.left + '"') : '';
    var pBdr = o.borderBottom ? '<w:pBdr><w:bottom w:val="single" w:sz="8" w:space="4" w:color="CBD5E1"/></w:pBdr>' : '';
    var pageBreak = o.pageBreakBefore ? '<w:pageBreakBefore/>' : '';
    return '<w:p><w:pPr>' + pageBreak + pBdr + '<w:spacing w:before="' + before + '" w:after="' + after + '"/>' +
      (left ? '<w:ind' + left + '/>' : '') +
      '</w:pPr><w:r><w:rPr>' + bold + italic + '<w:color w:val="' + color + '"/><w:sz w:val="' + sz + '"/></w:rPr>' +
      '<w:t xml:space="preserve">' + xmlDocxEsc(text) + '</w:t></w:r></w:p>';
  }

  async function exportPaketSoalDocx(paket, soalList, options) {
    if (!window.JSZip) throw new Error('Pustaka pembangun Word (.docx) belum siap. Muat ulang halaman.');
    var opts = options || {};
    var includeKey = opts.includeKey !== false;
    var schoolName = String(opts.schoolName || 'Sekolah Dasar').trim();
    var p = paket || {};
    var list = Array.isArray(soalList) ? soalList : [];

    var bodyParts = [];
    bodyParts.push(docxPara(schoolName.toUpperCase(), { sizeHalfPt: 22, bold: true, color: '1E3A8A', before: 0, after: 20 }));
    bodyParts.push(docxPara('NASKAH SOAL — ' + String(p.nama_paket || 'Paket Ujian TKA'), { sizeHalfPt: 28, bold: true, color: '0F275C', before: 0, after: 40 }));
    bodyParts.push(docxPara(
      'Mata Pelajaran: ' + String(p.mapel || '-') + '  |  Jumlah Soal: ' + list.length + ' Butir  |  Waktu: ' + (p.durasi_menit || 60) + ' Menit',
      { sizeHalfPt: 20, color: '475569', before: 0, after: 140, borderBottom: true }
    ));

    list.forEach(function (q, idx) {
      var no = idx + 1;
      var qLines = htmlToPlainLines(q.pertanyaan_html || '');
      var topikHint = (q.topik_kd && q.topik_kd !== 'Umum') ? (' [' + q.topik_kd + ']') : '';
      bodyParts.push(docxPara(no + '. ' + (qLines[0] || '') + topikHint, { sizeHalfPt: 21, bold: true, before: 140, after: 40 }));
      for (var li = 1; li < qLines.length; li++) {
        bodyParts.push(docxPara(qLines[li], { sizeHalfPt: 21, left: 360, before: 20, after: 40 }));
      }
      if (q.url_gambar_drive) {
        bodyParts.push(docxPara('[Gambar Soal tersedia di Portal / tautan: ' + q.url_gambar_drive + ']', { sizeHalfPt: 18, italic: true, color: '2563EB', left: 360, before: 20, after: 40 }));
      }

      if (q.tipe_soal === 'Isian_Singkat') {
        bodyParts.push(docxPara('Jawaban Singkat: ________________________________________', { sizeHalfPt: 20, color: '334155', left: 360, before: 40, after: 80 }));
      } else if (q.tipe_soal === 'PGK_Kategori') {
        var useSesuaiDocx = /(SESUAI|TIDAK|\bTS\b)/i.test(String(q.kunci_jawaban || ''));
        var lbl1Docx = useSesuaiDocx ? 'Sesuai' : 'Benar';
        var lbl2Docx = useSesuaiDocx ? 'Tidak Sesuai' : 'Salah';
        var stmtsDocx = [
          { k: 'A', v: q.opsi_a, img: q.gambar_opsi_a },
          { k: 'B', v: q.opsi_b, img: q.gambar_opsi_b },
          { k: 'C', v: q.opsi_c, img: q.gambar_opsi_c },
          { k: 'D', v: q.opsi_d, img: q.gambar_opsi_d }
        ].filter(function (o) { return String(o.v || '').trim() !== '' || String(o.img || '').trim() !== ''; });
        bodyParts.push(docxPara('Tentukan ' + lbl1Docx + ' atau ' + lbl2Docx + ' untuk setiap pernyataan berikut:', { sizeHalfPt: 19, italic: true, color: '475569', left: 360, before: 20, after: 40 }));
        var katTblBdr = '<w:tblBorders>' +
          '<w:top w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/>' +
          '<w:left w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/>' +
          '<w:bottom w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/>' +
          '<w:right w:val="single" w:sz="4" w:space="0" w:color="94A3B8"/>' +
          '<w:insideH w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
          '<w:insideV w:val="single" w:sz="4" w:space="0" w:color="CBD5E1"/>' +
        '</w:tblBorders>';
        function makeKatWordCell(txt, wDxa, hdr, center) {
          var shd = hdr ? '<w:shd w:val="clear" w:color="auto" w:fill="F1F5F9"/>' : '';
          var jc = center ? '<w:jc w:val="center"/>' : '';
          var rPr = '<w:rPr>' + (hdr ? '<w:b/>' : '') + '<w:sz w:val="19"/></w:rPr>';
          return '<w:tc><w:tcPr><w:tcW w:w="' + wDxa + '" w:type="dxa"/>' + shd + '</w:tcPr><w:p><w:pPr>' + jc + '<w:spacing w:before="40" w:after="40"/></w:pPr><w:r>' + rPr + '<w:t xml:space="preserve">' + xmlDocxEsc(txt) + '</w:t></w:r></w:p></w:tc>';
        }
        var katRowsXml = '<w:tr>' +
          makeKatWordCell('No', 650, true, true) +
          makeKatWordCell('Pernyataan', 6300, true, false) +
          makeKatWordCell(lbl1Docx, 1300, true, true) +
          makeKatWordCell(lbl2Docx, 1450, true, true) +
        '</w:tr>' + stmtsDocx.map(function (st, si) {
          var stmtTxt = String(st.v || '').trim() || ('[Lihat Gambar Pernyataan ' + (si + 1) + ']');
          if (String(st.v || '').trim() && String(st.img || '').trim()) {
            stmtTxt += ' [Gambar: ' + st.img + ']';
          }
          return '<w:tr>' +
            makeKatWordCell(String(si + 1), 650, false, true) +
            makeKatWordCell(stmtTxt, 6300, false, false) +
            makeKatWordCell('☐', 1300, false, true) +
            makeKatWordCell('☐', 1450, false, true) +
          '</w:tr>';
        }).join('');
        bodyParts.push('<w:tbl><w:tblPr><w:tblW w:w="9700" w:type="dxa"/><w:tblInd w:w="360" w:type="dxa"/>' + katTblBdr + '</w:tblPr><w:tblGrid><w:gridCol w:w="650"/><w:gridCol w:w="6300"/><w:gridCol w:w="1300"/><w:gridCol w:w="1450"/></w:tblGrid>' + katRowsXml + '</w:tbl>');
      } else {
        var isMcmaDocx = (q.tipe_soal === 'PG_Kompleks');
        if (isMcmaDocx) {
          bodyParts.push(docxPara('(Pilih lebih dari 1 jawaban yang benar)', { sizeHalfPt: 18, italic: true, color: '475569', left: 360, before: 10, after: 30 }));
        }
        [
          { k: 'A', v: q.opsi_a, img: q.gambar_opsi_a },
          { k: 'B', v: q.opsi_b, img: q.gambar_opsi_b },
          { k: 'C', v: q.opsi_c, img: q.gambar_opsi_c },
          { k: 'D', v: q.opsi_d, img: q.gambar_opsi_d }
        ].forEach(function (o) {
          if (!String(o.v || '').trim() && !String(o.img || '').trim()) return;
          var pfx = isMcmaDocx ? ('☐ ' + o.k + '. ') : (o.k + '. ');
          var txt = pfx + (String(o.v || '').trim() || '[Lihat Gambar Opsi]');
          bodyParts.push(docxPara(txt, { sizeHalfPt: 20, left: 440, before: 15, after: 25 }));
          if (o.img) {
            bodyParts.push(docxPara('[Gambar Opsi ' + o.k + ': ' + o.img + ']', { sizeHalfPt: 18, italic: true, color: '2563EB', left: 640, before: 0, after: 25 }));
          }
        });
      }
    });

    if (includeKey) {
      bodyParts.push(docxPara('KUNCI JAWABAN & PEMBAHASAN', { sizeHalfPt: 26, bold: true, color: '0F275C', pageBreakBefore: true, before: 0, after: 40 }));
      bodyParts.push(docxPara(String(p.nama_paket || '') + ' (' + String(p.mapel || '') + ')', { sizeHalfPt: 20, color: '475569', before: 0, after: 140, borderBottom: true }));
      list.forEach(function (q, idx) {
        var meta = (idx + 1) + '. Kunci: ' + String(q.kunci_jawaban || '-') + '  (' + String(q.tipe_soal || 'PG').replace('_', ' ') + ')';
        bodyParts.push(docxPara(meta, { sizeHalfPt: 21, bold: true, before: 100, after: 20 }));
        if (q.pembahasan) {
          bodyParts.push(docxPara('Pembahasan: ' + htmlToPlainLines(q.pembahasan).join(' '), { sizeHalfPt: 19, color: '334155', left: 320, before: 10, after: 60 }));
        }
      });
    }

    var docXml =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:body>' + bodyParts.join('') +
          '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1080" w:right="1080" w:bottom="1080" w:left="1080"/></w:sectPr>' +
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

    var zip = new window.JSZip();
    zip.file('[Content_Types].xml', contentTypesXml);
    zip.folder('_rels').file('.rels', rootRelsXml);
    zip.folder('word').file('document.xml', docXml);
    zip.folder('word').folder('_rels').file('document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>');

    var blob = await zip.generateAsync({
      type: 'blob',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    var safeName = String(p.nama_paket || 'Paket_TKA').replace(/[^A-Za-z0-9]+/g, '_');
    a.href = url;
    a.download = 'Naskah_Soal_' + safeName + (includeKey ? '_Plus_Kunci' : '') + '.docx';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1000);
  }

  function escHtmlSafe(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function formatPrintSoalHtml(raw) {
    var s = String(raw === undefined || raw === null ? '' : raw)
      .replace(/<script[\s\S]*?<\/script>/gi, '').trim();
    if (!s) return '';
    if (!/<(br|p|div|ul|ol|li)\b/i.test(s)) s = s.replace(/\r?\n/g, '<br>');
    return s;
  }

  function openPrintPaketSoal(paket, soalList, options) {
    var win = window.open('', '_blank');
    if (!win) return false;
    var opts = options || {};
    var includeKey = opts.includeKey !== false;
    var schoolName = String(opts.schoolName || 'Sekolah Dasar').trim();
    var p = paket || {};
    var list = Array.isArray(soalList) ? soalList : [];

    var qHtml = list.map(function (q, idx) {
      var opsHtml = '';
      if (q.tipe_soal === 'Isian_Singkat') {
        opsHtml = '<div style="margin-top:8px;color:#334155">Jawaban: _______________________________</div>';
      } else if (q.tipe_soal === 'PGK_Kategori') {
        var useSesuaiPrt = /(SESUAI|TIDAK|\bTS\b)/i.test(String(q.kunci_jawaban || ''));
        var lbl1Prt = useSesuaiPrt ? 'Sesuai' : 'Benar';
        var lbl2Prt = useSesuaiPrt ? 'Tidak Sesuai' : 'Salah';
        var stmtsPrt = [
          { k: 'A', v: q.opsi_a, img: q.gambar_opsi_a },
          { k: 'B', v: q.opsi_b, img: q.gambar_opsi_b },
          { k: 'C', v: q.opsi_c, img: q.gambar_opsi_c },
          { k: 'D', v: q.opsi_d, img: q.gambar_opsi_d }
        ].filter(function (o) { return String(o.v || '').trim() !== '' || String(o.img || '').trim() !== ''; });
        opsHtml = '<div style="font-size:11.5px;color:#475569;margin:6px 0 4px"><i>Tentukan ' + escHtmlSafe(lbl1Prt) + ' atau ' + escHtmlSafe(lbl2Prt) + ' untuk setiap pernyataan:</i></div>' +
          '<table style="margin-top:4px"><thead><tr><th style="width:32px;text-align:center">No</th><th>Pernyataan</th><th style="width:88px;text-align:center">' + escHtmlSafe(lbl1Prt) + '</th><th style="width:94px;text-align:center">' + escHtmlSafe(lbl2Prt) + '</th></tr></thead><tbody>' +
          stmtsPrt.map(function (st, si) {
            return '<tr><td style="text-align:center">' + (si + 1) + '</td><td>' +
              (st.v ? '<div>' + escHtmlSafe(st.v) + '</div>' : '') +
              (st.img ? '<div style="margin-top:4px"><img src="' + escHtmlSafe(st.img) + '" style="max-width:220px;max-height:140px;border:1px solid #E2E8F0;border-radius:6px"></div>' : '') +
            '</td><td style="text-align:center;font-size:15px">&#9744;</td><td style="text-align:center;font-size:15px">&#9744;</td></tr>';
          }).join('') +
          '</tbody></table>';
      } else {
        var isMcmaPrt = (q.tipe_soal === 'PG_Kompleks');
        var ops = [
          { k: 'A', v: q.opsi_a, img: q.gambar_opsi_a },
          { k: 'B', v: q.opsi_b, img: q.gambar_opsi_b },
          { k: 'C', v: q.opsi_c, img: q.gambar_opsi_c },
          { k: 'D', v: q.opsi_d, img: q.gambar_opsi_d }
        ].filter(function (o) { return String(o.v || '').trim() !== '' || String(o.img || '').trim() !== ''; });
        opsHtml = (isMcmaPrt ? '<div style="font-size:11.5px;color:#475569;margin:6px 0 2px"><i>(Pilih lebih dari 1 jawaban benar)</i></div>' : '') +
          '<div class="ops-list">' + ops.map(function (o) {
          return '<div class="op-row"><span class="op-k">' + (isMcmaPrt ? '&#9744; ' : '') + escHtmlSafe(o.k) + '.</span><div class="op-v">' +
            (o.v ? '<span>' + escHtmlSafe(o.v) + '</span>' : '') +
            (o.img ? '<div style="margin-top:4px"><img src="' + escHtmlSafe(o.img) + '" style="max-width:220px;max-height:150px;border:1px solid #E2E8F0;border-radius:6px"></div>' : '') +
          '</div></div>';
        }).join('') + '</div>';
      }
      return '<div class="q-item">' +
        '<div class="q-num">' + (idx + 1) + '.</div>' +
        '<div class="q-body">' +
          (q.url_gambar_drive ? '<div style="margin-bottom:8px"><img src="' + escHtmlSafe(q.url_gambar_drive) + '" style="max-width:100%;max-height:240px;border:1px solid #CBD5E1;border-radius:8px;padding:3px"></div>' : '') +
          '<div class="q-text">' + formatPrintSoalHtml(q.pertanyaan_html) + '</div>' +
          opsHtml +
        '</div>' +
      '</div>';
    }).join('');

    var keyHtml = includeKey
      ? '<div class="key-page">' +
          '<h2>Kunci Jawaban &amp; Pembahasan</h2>' +
          '<p class="sub">' + escHtmlSafe(p.nama_paket) + ' • ' + escHtmlSafe(p.mapel) + '</p>' +
          '<table><thead><tr><th style="width:44px">No</th><th style="width:90px">Tipe</th><th style="width:95px">Kunci</th><th>Pembahasan</th></tr></thead><tbody>' +
            list.map(function (q, idx) {
              return '<tr><td><b>' + (idx + 1) + '</b></td><td>' + escHtmlSafe(String(q.tipe_soal || 'PG').replace('_', ' ')) + '</td><td><b>' + escHtmlSafe(q.kunci_jawaban || '-') + '</b></td><td>' + (q.pembahasan ? formatPrintSoalHtml(q.pembahasan) : '-') + '</td></tr>';
            }).join('') +
          '</tbody></table>' +
        '</div>'
      : '';

    win.document.write(
      '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Naskah Soal — ' + escHtmlSafe(p.nama_paket) + '</title>' +
      '<style>' +
        'body{font-family:Inter,Arial,sans-serif;color:#0F172A;margin:0;padding:24px;line-height:1.5;font-size:13px}' +
        '.toolbar{position:sticky;top:0;background:#0F275C;color:#fff;padding:10px 16px;border-radius:10px;display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;gap:10px}' +
        '.toolbar button{border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer}' +
        '.btn-print{background:#2563EB;color:#fff}.btn-close{background:rgba(255,255,255,.18);color:#fff}' +
        '.kop{border-bottom:2px solid #0F275C;padding-bottom:10px;margin-bottom:18px}' +
        '.kop h1{margin:2px 0 4px;font-size:18px;color:#0F275C}.kop .sub{color:#475569;font-size:12px;margin:0}' +
        '.q-item{display:flex;gap:8px;margin-bottom:16px;break-inside:avoid;page-break-inside:avoid}' +
        '.q-num{font-weight:700;min-width:24px}.q-body{flex:1;min-width:0}' +
        '.ops-list{margin-top:6px;display:grid;gap:4px}.op-row{display:flex;gap:6px;align-items:flex-start}.op-k{font-weight:600;min-width:18px}.op-v{flex:1}' +
        '.key-page{page-break-before:always;margin-top:24px}.key-page h2{margin:0 0 4px;color:#0F275C;font-size:16px}.key-page .sub{margin:0 0 12px;color:#475569;font-size:12px}' +
        'table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #CBD5E1;padding:6px 8px;text-align:left;vertical-align:top}th{background:#F1F5F9}' +
        '@media print{.toolbar{display:none!important}body{padding:0}}' +
      '</style></head><body>' +
        '<div class="toolbar no-print"><span><b>Lembar Cetak / Simpan PDF</b> — Pastikan gambar sudah muncul semua lalu klik Cetak.</span>' +
          '<div style="display:flex;gap:8px"><button class="btn-print" onclick="window.print()">Cetak / Simpan PDF</button><button class="btn-close" onclick="window.close()">Tutup</button></div>' +
        '</div>' +
        '<div class="kop"><div style="font-size:11.5px;font-weight:700;color:#2563EB;text-transform:uppercase">' + escHtmlSafe(schoolName) + '</div>' +
          '<h1>' + escHtmlSafe(p.nama_paket) + '</h1>' +
          '<p class="sub">Mata Pelajaran: <b>' + escHtmlSafe(p.mapel) + '</b> • Jumlah Soal: <b>' + list.length + ' Butir</b> • Durasi: <b>' + (p.durasi_menit || 60) + ' Menit</b></p>' +
        '</div>' +
        qHtml + keyHtml +
      '</body></html>'
    );
    win.document.close();
    return true;
  }

  return {
    exportTkaResultsExcel: exportTkaResultsExcel,
    exportTkaResultsPdf: exportTkaResultsPdf,
    exportSurveyAnalyticsExcel: exportSurveyAnalyticsExcel,
    exportSurveyAnalyticsPdf: exportSurveyAnalyticsPdf,
    exportPaketSoalDocx: exportPaketSoalDocx,
    openPrintPaketSoal: openPrintPaketSoal,
    exportPasswordSlipsPdf: exportPasswordSlipsPdf,
    downloadJson: downloadJson
  };
})();
