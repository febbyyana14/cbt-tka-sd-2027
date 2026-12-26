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

  function exportTkaResultsExcel(results, schoolName, analysis) {
    if (!window.XLSX) { alert('Pustaka Excel belum dimuat.'); return; }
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
    var wb = window.XLSX.utils.book_new();
    var ws1 = window.XLSX.utils.json_to_sheet(rows.length ? rows : [{ Info: 'Belum ada data hasil ujian' }]);
    window.XLSX.utils.book_append_sheet(wb, ws1, 'Rekap_Nilai_TKA');

    if (analysis && Array.isArray(analysis.elemenList) && analysis.elemenList.length) {
      var elRows = analysis.elemenList.map(function (el, idx) {
        return {
          Urutan: idx + 1,
          Mata_Pelajaran: el.mapel,
          Elemen_Pusmendik_BSKAP_2025: el.elemen,
          Jumlah_Butir_Soal: el.soalCount,
          Jawaban_Benar: el.benar,
          Jawaban_Salah: el.salah,
          Total_Dijawab: el.total,
          Ketuntasan_Persen: el.total ? el.pct : '-',
          Status: el.status,
          Saran_Tindak_Lanjut: el.saran
        };
      });
      var wsEl = window.XLSX.utils.json_to_sheet(elRows);
      window.XLSX.utils.book_append_sheet(wb, wsEl, 'Ringkasan_Kisi_Pusmendik');
    }

    if (analysis && Array.isArray(analysis.indikatorList) && analysis.indikatorList.length) {
      var indRows = analysis.indikatorList.map(function (it, idx) {
        return {
          Urutan: idx + 1,
          Indikator_Subkompetensi: it.topik,
          Elemen_Pusmendik: it.elemen || '-',
          Mata_Pelajaran: it.mapel,
          Jumlah_Butir_Soal: it.soalCount,
          Jawaban_Benar: it.benar,
          Jawaban_Salah: it.salah,
          Total_Dijawab: it.total,
          Ketuntasan_Persen: it.pct,
          Kategori: it.status,
          Saran_Tindak_Lanjut: it.saran
        };
      });
      var ws2 = window.XLSX.utils.json_to_sheet(indRows);
      window.XLSX.utils.book_append_sheet(wb, ws2, 'Analisis_Indikator_KD');
    }

    if (analysis && Array.isArray(analysis.butirList) && analysis.butirList.length) {
      var butirRows = analysis.butirList.map(function (b, idx) {
        return {
          Urutan: idx + 1,
          No_Soal: b.no_soal || '-',
          Kode_Soal: b.id_soal || '-',
          Paket_Ujian: b.nama_paket || '-',
          Mata_Pelajaran: b.mapel || '-',
          Elemen_Pusmendik: b.elemen || '-',
          Indikator_Subkompetensi: b.topik_kd || '-',
          Jml_Benar: b.benar,
          Jml_Salah: b.salah,
          Persen_Benar: b.pct,
          Tingkat_Kesukaran: b.level,
          Kunci_Jawaban: b.kunci || '-',
          Kesalahan_Terbanyak: b.topDistractor || '-'
        };
      });
      var ws3 = window.XLSX.utils.json_to_sheet(butirRows);
      window.XLSX.utils.book_append_sheet(wb, ws3, 'Analisis_Butir_Soal');
    }

    window.XLSX.writeFile(wb, 'Rekap_dan_Analisis_TKA_' + (schoolName || 'SD').replace(/\s+/g, '_') + '.xlsx');
  }

  function exportTkaAnalysisPdf(analysis, meta) {
    if (!window.jspdf || !window.jspdf.jsPDF) { alert('Pustaka PDF belum dimuat.'); return; }
    var ana = analysis || {};
    var m = meta || {};
    var elems = Array.isArray(ana.elemenList) ? ana.elemenList : [];
    var inds = Array.isArray(ana.indikatorList) ? ana.indikatorList : [];
    var butirs = Array.isArray(ana.butirList) ? ana.butirList : [];
    var doc = new window.jspdf.jsPDF('p', 'mm', 'a4');

    doc.setFontSize(13);
    doc.setTextColor(15, 39, 92);
    doc.text('Laporan Analisis Kisi-Kisi Pusmendik & Butir Soal TKA SD 2027', 14, 17);

    doc.setFontSize(9.2);
    doc.setTextColor(71, 85, 105);
    var sub1 = (m.schoolName || 'Sekolah Dasar') + (m.paketLabel ? (' • Paket: ' + m.paketLabel) : ' • Semua Paket');
    doc.text(sub1, 14, 22.8);
    doc.text('Acuan: Kerangka Asesmen TKA SD/MI Kemendikdasmen (BSKAP No. 047/H/AN/2025) • ' + (ana.submissionsWithDetail || 0) + ' sesi • ' + new Date().toLocaleString('id-ID'), 14, 28);

    var weakestTxt = ana.weakest ? (ana.weakest.topik + ' (' + ana.weakest.pct + '%)') : '-';
    var strongestTxt = ana.strongest ? (ana.strongest.topik + ' (' + ana.strongest.pct + '%)') : '-';
    doc.setFillColor(245, 248, 253);
    doc.setDrawColor(191, 219, 254);
    doc.roundedRect(14, 31.5, 182, 18, 2, 2, 'FD');
    doc.setFontSize(8.6);
    doc.setTextColor(15, 23, 42);
    doc.text('Indikator Perlu Penguatan (<60%): ' + (ana.weakCount || 0) + '  |  Perlu Latihan (60-79%): ' + (ana.warnCount || 0) + '  |  Tuntas (>=80%): ' + (ana.goodCount || 0), 17, 37.6);
    doc.setTextColor(185, 28, 28);
    doc.text('Indikator Terlemah: ' + doc.splitTextToSize(weakestTxt, 165)[0], 17, 42.8);
    doc.setTextColor(21, 128, 61);
    doc.text('Indikator Terkuat: ' + doc.splitTextToSize(strongestTxt, 165)[0], 17, 47.4);

    var curY = 56;
    if (elems.length) {
      doc.setFontSize(10.2);
      doc.setTextColor(15, 39, 92);
      doc.text('1. Peta Capaian Elemen Kisi-Kisi Resmi Pusmendik (BSKAP 047/2025)', 14, curY);
      doc.autoTable({
        startY: curY + 3,
        head: [['Mapel', 'Elemen / Kompetensi Resmi', 'Butir', 'B / Total', '% Benar', 'Status', 'Saran Tindak Lanjut']],
        body: elems.map(function (el) {
          return [
            el.mapel,
            el.elemen,
            el.soalCount,
            el.total ? (el.benar + ' / ' + el.total) : '-',
            el.total ? (el.pct + '%') : '-',
            el.status,
            el.saran
          ];
        }),
        styles: { fontSize: 7.7, cellPadding: 2.3 },
        headStyles: { fillColor: [15, 39, 92], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] }
      });
      curY = (doc.lastAutoTable && doc.lastAutoTable.finalY ? doc.lastAutoTable.finalY : curY + 40) + 9;
      if (curY > 240) { doc.addPage(); curY = 18; }
    }

    doc.setFontSize(10.2);
    doc.setTextColor(15, 39, 92);
    doc.text((elems.length ? '2. ' : '1. ') + 'Rincian Subkompetensi / Indikator Soal (Terlemah ke Terkuat)', 14, curY);

    doc.autoTable({
      startY: curY + 3,
      head: [['No', 'Indikator / Subkompetensi', 'Elemen Pusmendik', 'B / Total', '% Benar', 'Status', 'Saran Tindak Lanjut']],
      body: inds.length ? inds.map(function (it, idx) {
        return [
          idx + 1,
          it.topik,
          it.elemen || '-',
          it.benar + ' / ' + it.total,
          it.pct + '%',
          it.status,
          it.saran
        ];
      }) : [['-', 'Belum ada data rincian butir soal untuk dianalisis.', '-', '-', '-', '-', '-']],
      styles: { fontSize: 7.6, cellPadding: 2.2 },
      headStyles: { fillColor: [15, 39, 92], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { cellWidth: 8 },
        1: { cellWidth: 42 },
        2: { cellWidth: 29 },
        3: { cellWidth: 16 },
        4: { cellWidth: 15 },
        5: { cellWidth: 23 },
        6: { cellWidth: 49 }
      }
    });

    if (butirs.length) {
      var nextY = (doc.lastAutoTable && doc.lastAutoTable.finalY ? doc.lastAutoTable.finalY : 120) + 9;
      if (nextY > 245) {
        doc.addPage();
        nextY = 18;
      }
      doc.setFontSize(10.2);
      doc.setTextColor(15, 39, 92);
      doc.text((elems.length ? '3. ' : '2. ') + 'Daftar Butir Soal Paling Banyak Salah (Top 15 Tersulit)', 14, nextY);

      doc.autoTable({
        startY: nextY + 3,
        head: [['No', 'Soal', 'Indikator / Elemen', 'Paket', 'B / S', '% Benar', 'Kesukaran', 'Salah Terbanyak']],
        body: butirs.slice(0, 15).map(function (b, idx) {
          return [
            idx + 1,
            b.no_soal ? ('No. ' + b.no_soal) : (b.id_soal || '-'),
            (b.topik_kd || '-') + (b.elemen ? (' [' + b.elemen + ']') : ''),
            b.nama_paket || '-',
            b.benar + ' / ' + b.salah,
            b.pct + '%',
            b.level,
            b.topDistractor || '-'
          ];
        }),
        styles: { fontSize: 7.4, cellPadding: 2.1 },
        headStyles: { fillColor: [15, 39, 92], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] }
      });
    }

    var safeName = String(m.schoolName || 'Sekolah').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 28);
    doc.save('Analisis_Kisi_Pusmendik_TKA_' + safeName + '.pdf');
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
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 1000);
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

  function resolveKartuPasswordText(stu, opts) {
    var o = opts || {};
    var mode = o.passwordMode || 'individual';
    if (mode === 'individual') {
      var p = stu.sandi_kartu || stu.oneTimeTempPassword || stu.temp_password || stu.password || '';
      return String(p).trim() || '________________';
    }
    if (mode === 'uniform') {
      return String(o.uniformPassword || '').trim() || '________________';
    }
    if (mode === 'note') {
      return 'Sesuai sandi dari Guru';
    }
    return '________________';
  }

  function makeQrDataUrl(text, sizePx) {
    var val = String(text || '').trim();
    if (!val || typeof window.qrcode !== 'function') return '';
    try {
      var qr = window.qrcode(0, 'M');
      qr.addData(val);
      qr.make();
      var count = qr.getModuleCount();
      var quiet = 2;
      var total = count + quiet * 2;
      var px = sizePx || 180;
      var cell = Math.max(2, Math.floor(px / total));
      var dim = total * cell;
      var cv = document.createElement('canvas');
      cv.width = dim;
      cv.height = dim;
      var c2 = cv.getContext('2d');
      c2.fillStyle = '#FFFFFF';
      c2.fillRect(0, 0, dim, dim);
      c2.fillStyle = '#0F172A';
      for (var r = 0; r < count; r++) {
        for (var col = 0; col < count; col++) {
          if (qr.isDark(r, col)) {
            c2.fillRect((col + quiet) * cell, (r + quiet) * cell, cell, cell);
          }
        }
      }
      return cv.toDataURL('image/png');
    } catch (e) {
      return '';
    }
  }

  function resolveKartuSigner(o) {
    var role = String((o && o.signerRole) || '').trim();
    if (!role && o && o.includeSign) role = 'Proktor / Wali Kelas';
    return {
      role: role,
      name: String((o && o.signerName) || '').trim(),
      nip: String((o && o.signerNip) || '').trim()
    };
  }

  function exportKartuPesertaPdf(students, options) {
    if (!window.jspdf || !window.jspdf.jsPDF) { alert('Pustaka PDF belum dimuat.'); return false; }
    var list = Array.isArray(students) ? students : [];
    if (!list.length) return false;

    var o = options || {};
    var perPage = Number(o.cardsPerPage) === 8 ? 8 : 10;
    var isCompact10 = (perPage === 10);
    var schoolName = String(o.schoolName || 'Sekolah Dasar').trim();
    var examTitle = String(o.examTitle || 'KARTU PESERTA UJIAN CBT TKA SD 2027').trim().toUpperCase();
    var tahunAjaran = String(o.tahunAjaran || '').trim();
    var ruangSesi = String(o.ruangSesi || '').trim();
    var portalUrl = String(o.portalUrl || '').trim();
    var showQr = o.showQr !== false && !!portalUrl;
    var qrDataUrl = showQr ? makeQrDataUrl(portalUrl, 200) : '';
    var signer = resolveKartuSigner(o);
    var hasSigner = !!signer.role;

    var doc = new window.jspdf.jsPDF('p', 'mm', 'a4');
    var marginX = 8;
    var marginY = isCompact10 ? 8 : 9;
    var gapX = 4;
    var gapY = isCompact10 ? 3.5 : 4;
    var cardW = 95;
    var cardH = isCompact10 ? 53.4 : 66.5;

    list.forEach(function (stu, idx) {
      if (idx > 0 && idx % perPage === 0) doc.addPage();
      var slot = idx % perPage;
      var col = slot % 2;
      var row = Math.floor(slot / 2);
      var x = marginX + col * (cardW + gapX);
      var y = marginY + row * (cardH + gapY);

      // Bingkai kartu garis putus-putus (siap potong)
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(148, 163, 184);
      doc.setLineWidth(0.3);
      if (typeof doc.setLineDashPattern === 'function') doc.setLineDashPattern([1.8, 1.4], 0);
      doc.rect(x, y, cardW, cardH, 'FD');
      if (typeof doc.setLineDashPattern === 'function') doc.setLineDashPattern([], 0);

      // Header Navy Kop Kartu
      var headH = isCompact10 ? 10.5 : 12.5;
      doc.setFillColor(15, 39, 92);
      doc.rect(x, y, cardW, headH, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isCompact10 ? 7.1 : 7.6);
      doc.setTextColor(255, 255, 255);
      var titleLines = doc.splitTextToSize(examTitle, cardW - 16);
      doc.text(titleLines[0] || examTitle, x + cardW / 2, y + (isCompact10 ? 4.4 : 5.1), { align: 'center' });

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(isCompact10 ? 6.2 : 6.6);
      doc.setTextColor(191, 219, 254);
      var subKop = schoolName + (tahunAjaran ? (' • TA ' + tahunAjaran) : '');
      var subLines = doc.splitTextToSize(subKop, cardW - 8);
      doc.text(subLines[0] || subKop, x + cardW / 2, y + (isCompact10 ? 8.4 : 9.8), { align: 'center' });

      // Nomor urut kecil di pojok kanan atas
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(isCompact10 ? 5.8 : 6.2);
      doc.setTextColor(147, 197, 253);
      doc.text('#' + (idx + 1), x + cardW - 2.6, y + (isCompact10 ? 3.6 : 4.0), { align: 'right' });

      var passTxt = resolveKartuPasswordText(stu, o);
      var isNotePass = (o.passwordMode === 'note');
      var boxY;
      var boxH;

      if (isCompact10) {
        // Mode 10 Kartu/Lembar (Super Hemat, 95 x 53.4 mm)
        var cLblX = x + 3.5;
        var cColX = x + 17.5;
        var cValX = x + 19.5;
        var cValW = cardW - 22.5;

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(71, 85, 105);
        doc.text('Nama', cLblX, y + 14.3);
        doc.text(':', cColX, y + 14.3);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.6);
        doc.setTextColor(15, 23, 42);
        var nmLine = doc.splitTextToSize(String(stu.nama_lengkap || '-'), cValW)[0] || '-';
        doc.text(nmLine, cValX, y + 14.3);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(71, 85, 105);
        doc.text(ruangSesi ? 'Kls / Rng' : 'Kelas', cLblX, y + 18.4);
        doc.text(':', cColX, y + 18.4);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.0);
        doc.setTextColor(15, 23, 42);
        var klsInfo = String(stu.kelas_rombel || '-') + (ruangSesi ? ('  •  ' + ruangSesi) : '');
        doc.text(doc.splitTextToSize(klsInfo, cValW)[0] || klsInfo, cValX, y + 18.4);

        // Kotak Kredensial Login (Padat)
        boxY = y + 20.4;
        boxH = 11.6;
        doc.setFillColor(245, 248, 253);
        doc.setDrawColor(191, 219, 254);
        doc.setLineWidth(0.28);
        doc.roundedRect(x + 3.2, boxY, cardW - 6.4, boxH, 1.5, 1.5, 'FD');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.6);
        doc.setTextColor(71, 85, 105);
        doc.text('Username / NISN', x + 5.2, boxY + 4.4);
        doc.text(':', x + 27.5, boxY + 4.4);
        doc.setFont('courier', 'bold');
        doc.setFontSize(8.4);
        doc.setTextColor(29, 78, 216);
        doc.text(String(stu.username_nisn || '-'), x + 29.8, boxY + 4.4);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.6);
        doc.setTextColor(71, 85, 105);
        doc.text('Kata Sandi', x + 5.2, boxY + 9.4);
        doc.text(':', x + 27.5, boxY + 9.4);
        doc.setFont(isNotePass ? 'helvetica' : 'courier', isNotePass ? 'italic' : 'bold');
        doc.setFontSize(isNotePass ? 6.8 : 8.4);
        doc.setTextColor(15, 23, 42);
        doc.text(doc.splitTextToSize(passTxt, cardW - 35)[0] || passTxt, x + 29.8, boxY + 9.4);

        // Area Bawah Padat (y + 33.4 s.d. y + 53.4)
        if (qrDataUrl) {
          var qrSz10 = 15.0;
          var qrY10 = y + 33.8;
          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(0.22);
          doc.rect(x + 3.3, qrY10 - 0.25, qrSz10 + 0.5, qrSz10 + 0.5, 'S');
          doc.addImage(qrDataUrl, 'PNG', x + 3.55, qrY10, qrSz10, qrSz10);

          var qrTxtX10 = x + 20.5;
          var qrTxtW10 = hasSigner ? 35.5 : (cardW - 24);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(5.8);
          doc.setTextColor(15, 39, 92);
          doc.text('Scan QR Masuk:', qrTxtX10, qrY10 + 3.0);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.2);
          doc.setTextColor(37, 99, 235);
          var urlW10 = doc.splitTextToSize(portalUrl, qrTxtW10);
          for (var u10 = 0; u10 < Math.min(3, urlW10.length); u10++) {
            doc.text(urlW10[u10], qrTxtX10, qrY10 + 6.0 + u10 * 2.6);
          }
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(5.2);
          doc.setTextColor(100, 116, 139);
          doc.text('Bawa kartu ini saat ujian.', x + 3.5, y + cardH - 2.0);
        } else {
          if (portalUrl) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(5.7);
            doc.setTextColor(37, 99, 235);
            var pMax10 = hasSigner ? 50 : (cardW - 7);
            var pL10 = doc.splitTextToSize('Portal: ' + portalUrl, pMax10);
            for (var p10 = 0; p10 < Math.min(2, pL10.length); p10++) {
              doc.text(pL10[p10], x + 3.5, y + 36.8 + p10 * 3.0);
            }
          }
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(5.5);
          doc.setTextColor(100, 116, 139);
          doc.text('Simpan & bawa kartu saat ujian.', x + 3.5, y + cardH - 2.3);
        }

        if (hasSigner) {
          var sigCx10 = x + cardW - 18.5;
          var sigMaxW10 = 34;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.8);
          doc.setTextColor(51, 65, 85);
          doc.text(doc.splitTextToSize(signer.role, sigMaxW10)[0] || signer.role, sigCx10, y + 36.2, { align: 'center' });

          var nameY10 = signer.nip ? (y + 46.8) : (y + 49.0);
          var lineY10 = nameY10 + 0.9;
          if (signer.name) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(5.9);
            doc.setTextColor(15, 23, 42);
            doc.text(doc.splitTextToSize(signer.name, sigMaxW10)[0] || signer.name, sigCx10, nameY10, { align: 'center' });
          }
          doc.setDrawColor(148, 163, 184);
          doc.setLineWidth(0.22);
          doc.line(sigCx10 - 14, lineY10, sigCx10 + 14, lineY10);

          if (signer.nip) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(5.2);
            doc.setTextColor(71, 85, 105);
            doc.text(doc.splitTextToSize('NIP. ' + signer.nip, sigMaxW10)[0] || ('NIP. ' + signer.nip), sigCx10, y + 50.8, { align: 'center' });
          }
        }
      } else {
        // Mode 8 Kartu/Lembar (Lebih Lega untuk TTD, 95 x 66.5 mm)
        var curY = y + 17.0;
        var lblX = x + 4.0;
        var colonX = x + 23.5;
        var valX = x + 25.5;
        var valMaxW = cardW - 29.0;

        var drawField8 = function (label, val, optsF) {
          var f = optsF || {};
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(7.2);
          doc.setTextColor(71, 85, 105);
          doc.text(label, lblX, curY);
          doc.text(':', colonX, curY);

          doc.setFont(f.mono ? 'courier' : 'helvetica', f.bold ? 'bold' : 'normal');
          doc.setFontSize(f.size || 7.8);
          if (f.color) doc.setTextColor(f.color[0], f.color[1], f.color[2]);
          else doc.setTextColor(15, 23, 42);
          var wrapped = doc.splitTextToSize(String(val || '-'), valMaxW);
          var maxLines = f.maxLines || 1;
          var usedLines = Math.min(maxLines, wrapped.length);
          for (var li = 0; li < usedLines; li++) {
            doc.text(wrapped[li], valX, curY + li * 3.6);
          }
          curY += (usedLines > 1 ? 8.0 : 4.7);
        };

        drawField8('Nama Peserta', stu.nama_lengkap || '-', { bold: true, size: 8.0, maxLines: ruangSesi ? 1 : 2 });
        drawField8('Kelas / Rombel', stu.kelas_rombel || '-', { bold: true, size: 7.7 });
        if (ruangSesi) drawField8('Ruang / Sesi', ruangSesi, { bold: false, size: 7.5 });

        // Kotak Kredensial Login
        boxY = Math.min(curY - 0.8, y + 29.2);
        boxH = 13.0;
        doc.setFillColor(245, 248, 253);
        doc.setDrawColor(191, 219, 254);
        doc.setLineWidth(0.28);
        doc.roundedRect(x + 3.6, boxY, cardW - 7.2, boxH, 1.8, 1.8, 'FD');

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.0);
        doc.setTextColor(71, 85, 105);
        doc.text('Username / NISN', x + 5.8, boxY + 4.8);
        doc.text(':', x + 29.0, boxY + 4.8);
        doc.setFont('courier', 'bold');
        doc.setFontSize(8.8);
        doc.setTextColor(29, 78, 216);
        doc.text(String(stu.username_nisn || '-'), x + 31.3, boxY + 4.8);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7.0);
        doc.setTextColor(71, 85, 105);
        doc.text('Kata Sandi', x + 5.8, boxY + 10.4);
        doc.text(':', x + 29.0, boxY + 10.4);
        doc.setFont(isNotePass ? 'helvetica' : 'courier', isNotePass ? 'italic' : 'bold');
        doc.setFontSize(isNotePass ? 7.3 : 8.8);
        doc.setTextColor(15, 23, 42);
        doc.text(doc.splitTextToSize(passTxt, cardW - 37)[0] || passTxt, x + 31.3, boxY + 10.4);

        // Area Bawah: Kiri = QR Code + Link Portal, Kanan = Penanda Tangan (Opsional)
        var bottomTopY = Math.max(boxY + boxH + 2.4, y + 44.0);
        if (qrDataUrl) {
          var qrSize = 16.2;
          var qrY = Math.min(bottomTopY, y + cardH - qrSize - 5.2);
          doc.setDrawColor(203, 213, 225);
          doc.setLineWidth(0.25);
          doc.rect(x + 3.7, qrY - 0.3, qrSize + 0.6, qrSize + 0.6, 'S');
          doc.addImage(qrDataUrl, 'PNG', x + 4.0, qrY, qrSize, qrSize);

          var qrTxtX = x + 22.2;
          var qrTxtW = hasSigner ? 33.5 : (cardW - 26.5);
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(6.1);
          doc.setTextColor(15, 39, 92);
          doc.text('Scan QR Masuk:', qrTxtX, qrY + 3.3);
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(5.5);
          doc.setTextColor(37, 99, 235);
          var urlWrapped = doc.splitTextToSize(portalUrl, qrTxtW);
          for (var ui = 0; ui < Math.min(3, urlWrapped.length); ui++) {
            doc.text(urlWrapped[ui], qrTxtX, qrY + 6.6 + ui * 2.8);
          }
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(5.6);
          doc.setTextColor(100, 116, 139);
          doc.text('Bawa kartu ini saat ujian.', x + 4.0, y + cardH - 2.3);
        } else {
          if (portalUrl) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(6.1);
            doc.setTextColor(37, 99, 235);
            var urlMaxW = hasSigner ? 49 : (cardW - 8);
            var pLines = doc.splitTextToSize('Portal: ' + portalUrl, urlMaxW);
            for (var pi = 0; pi < Math.min(2, pLines.length); pi++) {
              doc.text(pLines[pi], x + 4.0, bottomTopY + 3.0 + pi * 3.1);
            }
          }
          doc.setFont('helvetica', 'italic');
          doc.setFontSize(5.8);
          doc.setTextColor(100, 116, 139);
          doc.text('Simpan & bawa kartu ini saat ujian.', x + 4.0, y + cardH - 2.5);
        }

        if (hasSigner) {
          var sigCx = x + cardW - 19.0;
          var sigMaxW = 35;
          doc.setFont('helvetica', 'normal');
          doc.setFontSize(6.3);
          doc.setTextColor(51, 65, 85);
          doc.text(doc.splitTextToSize(signer.role, sigMaxW)[0] || signer.role, sigCx, y + 46.8, { align: 'center' });

          var nameY8 = signer.nip ? (y + 59.4) : (y + 61.8);
          var lineY8 = nameY8 + 1.0;
          if (signer.name) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(6.4);
            doc.setTextColor(15, 23, 42);
            doc.text(doc.splitTextToSize(signer.name, sigMaxW)[0] || signer.name, sigCx, nameY8, { align: 'center' });
          }
          doc.setDrawColor(148, 163, 184);
          doc.setLineWidth(0.24);
          doc.line(sigCx - 15, lineY8, sigCx + 15, lineY8);

          if (signer.nip) {
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(5.6);
            doc.setTextColor(71, 85, 105);
            doc.text(doc.splitTextToSize('NIP. ' + signer.nip, sigMaxW)[0] || ('NIP. ' + signer.nip), sigCx, y + 63.8, { align: 'center' });
          }
        }
      }
    });

    var safeKls = String(o.kelasLabel || 'Semua_Kelas').replace(/[^A-Za-z0-9]+/g, '_');
    var safeSek = schoolName.replace(/[^A-Za-z0-9]+/g, '_').slice(0, 28);
    doc.save('Kartu_Peserta_Ujian_' + perPage + 'perLembar_' + safeKls + '_' + safeSek + '.pdf');
    return true;
  }

  function openPrintKartuPeserta(students, options) {
    var list = Array.isArray(students) ? students : [];
    if (!list.length) return false;
    var win = window.open('', '_blank');
    if (!win) return false;

    var o = options || {};
    var perPage = Number(o.cardsPerPage) === 8 ? 8 : 10;
    var isCompact10 = (perPage === 10);
    var schoolName = String(o.schoolName || 'Sekolah Dasar').trim();
    var examTitle = String(o.examTitle || 'KARTU PESERTA UJIAN CBT TKA SD 2027').trim().toUpperCase();
    var tahunAjaran = String(o.tahunAjaran || '').trim();
    var ruangSesi = String(o.ruangSesi || '').trim();
    var portalUrl = String(o.portalUrl || '').trim();
    var showQr = o.showQr !== false && !!portalUrl;
    var qrDataUrl = showQr ? makeQrDataUrl(portalUrl, 200) : '';
    var logoUrl = String(o.logoUrl || '').trim();
    var signer = resolveKartuSigner(o);
    var hasSigner = !!signer.role;

    var pages = [];
    for (var i = 0; i < list.length; i += perPage) {
      pages.push(list.slice(i, i + perPage));
    }

    var pagesHtml = pages.map(function (pageItems, pIdx) {
      var cardsHtml = pageItems.map(function (stu, j) {
        var noUrut = pIdx * perPage + j + 1;
        var passTxt = resolveKartuPasswordText(stu, o);
        var isNotePass = (o.passwordMode === 'note');
        var qrBlockHtml = qrDataUrl
          ? '<div class="kp-qr-wrap">' +
              '<img class="kp-qr" src="' + qrDataUrl + '" alt="QR Portal">' +
              '<div class="kp-qr-meta">' +
                '<div class="kp-qr-lbl">Scan QR Masuk:</div>' +
                '<div class="kp-portal">' + escHtmlSafe(portalUrl) + '</div>' +
                '<div class="kp-note">Bawa kartu saat ujian.</div>' +
              '</div>' +
            '</div>'
          : '<div class="kp-left-plain">' +
              (portalUrl ? '<div class="kp-portal">Portal: ' + escHtmlSafe(portalUrl) + '</div>' : '') +
              '<div class="kp-note">Bawa kartu ini saat ujian berlangsung.</div>' +
            '</div>';

        var signerBlockHtml = hasSigner
          ? '<div class="kp-sign">' +
              '<div class="kp-sign-role">' + escHtmlSafe(signer.role) + '</div>' +
              '<div class="kp-sign-space"></div>' +
              (signer.name
                ? '<div class="kp-sign-name">' + escHtmlSafe(signer.name) + '</div>'
                : '<div class="kp-sign-line"></div>') +
              (signer.nip ? '<div class="kp-sign-nip">NIP. ' + escHtmlSafe(signer.nip) + '</div>' : '') +
            '</div>'
          : '';

        var infoRowsHtml = isCompact10
          ? '<tr><td class="k">Nama</td><td class="c">:</td><td class="v"><b>' + escHtmlSafe(stu.nama_lengkap || '-') + '</b></td></tr>' +
            '<tr><td class="k">' + (ruangSesi ? 'Kls / Rng' : 'Kelas') + '</td><td class="c">:</td><td class="v">' + escHtmlSafe(stu.kelas_rombel || '-') + (ruangSesi ? (' • ' + escHtmlSafe(ruangSesi)) : '') + '</td></tr>'
          : '<tr><td class="k">Nama Peserta</td><td class="c">:</td><td class="v"><b>' + escHtmlSafe(stu.nama_lengkap || '-') + '</b></td></tr>' +
            '<tr><td class="k">Kelas / Rombel</td><td class="c">:</td><td class="v">' + escHtmlSafe(stu.kelas_rombel || '-') + '</td></tr>' +
            (ruangSesi ? '<tr><td class="k">Ruang / Sesi</td><td class="c">:</td><td class="v">' + escHtmlSafe(ruangSesi) + '</td></tr>' : '');

        return '<div class="kp-card">' +
          '<div class="kp-head">' +
            (logoUrl ? '<img class="kp-logo" src="' + escHtmlSafe(logoUrl) + '" alt="Logo">' : '<div class="kp-logo-ph">TKA</div>') +
            '<div class="kp-kop">' +
              '<div class="kp-title">' + escHtmlSafe(examTitle) + '</div>' +
              '<div class="kp-school">' + escHtmlSafe(schoolName) + (tahunAjaran ? (' • TA ' + escHtmlSafe(tahunAjaran)) : '') + '</div>' +
            '</div>' +
            '<div class="kp-no">#' + noUrut + '</div>' +
          '</div>' +
          '<div class="kp-body">' +
            '<table class="kp-info">' + infoRowsHtml + '</table>' +
            '<div class="kp-cred">' +
              '<div class="kp-cred-row"><span>Username / NISN</span><code>' + escHtmlSafe(stu.username_nisn || '-') + '</code></div>' +
              '<div class="kp-cred-row"><span>Kata Sandi</span><code class="' + (isNotePass ? 'is-note' : 'is-pass') + '">' + escHtmlSafe(passTxt) + '</code></div>' +
            '</div>' +
          '</div>' +
          '<div class="kp-foot">' + qrBlockHtml + signerBlockHtml + '</div>' +
        '</div>';
      }).join('');
      return '<div class="sheet-page ' + (isCompact10 ? 'is-per-10' : 'is-per-8') + '">' + cardsHtml + '</div>';
    }).join('');

    win.document.write(
      '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Kartu Peserta Ujian — ' + escHtmlSafe(schoolName) + '</title>' +
      '<style>' +
        '@page{size:A4 portrait;margin:7mm}' +
        '*{box-sizing:border-box}' +
        'body{font-family:Inter,Segoe UI,Arial,sans-serif;color:#0F172A;margin:0;padding:14px;background:#F1F5F9}' +
        '.toolbar{position:sticky;top:0;z-index:10;background:#0F275C;color:#fff;padding:10px 16px;border-radius:10px;display:flex;justify-content:space-between;align-items:center;margin:0 auto 14px;max-width:210mm;gap:10px;flex-wrap:wrap}' +
        '.toolbar button{border:0;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer;font-size:13px}' +
        '.btn-print{background:#2563EB;color:#fff}.btn-close{background:rgba(255,255,255,.18);color:#fff}' +
        '.sheet-page{width:196mm;min-height:280mm;margin:0 auto 14px;background:#fff;padding:3mm;display:grid;grid-template-columns:repeat(2,1fr);box-shadow:0 4px 18px rgba(15,23,42,.08);page-break-after:always;break-after:page}' +
        '.sheet-page.is-per-10{grid-auto-rows:53mm;gap:3.2mm}' +
        '.sheet-page.is-per-8{grid-auto-rows:66.5mm;gap:4mm}' +
        '.sheet-page:last-child{page-break-after:auto;break-after:auto}' +
        '.kp-card{border:1.25px dashed #94A3B8;border-radius:7px;overflow:hidden;display:flex;flex-direction:column;background:#fff;page-break-inside:avoid;break-inside:avoid}' +
        '.kp-head{background:#0F275C;color:#fff;padding:5px 9px;display:flex;align-items:center;gap:7px;flex-shrink:0}' +
        '.kp-logo{width:24px;height:24px;border-radius:5px;object-fit:contain;background:#fff;padding:1.5px;flex-shrink:0}' +
        '.kp-logo-ph{width:24px;height:24px;border-radius:5px;background:#2563EB;color:#fff;display:grid;place-items:center;font-weight:800;font-size:9px;flex-shrink:0}' +
        '.kp-kop{flex:1;min-width:0}.kp-title{font-size:9.2px;font-weight:800;line-height:1.18;letter-spacing:.02em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.kp-school{font-size:8.2px;color:#BFDBFE;margin-top:1.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '.kp-no{font-size:8px;font-weight:700;color:#93C5FD;align-self:flex-start;flex-shrink:0}' +
        '.kp-body{padding:5.5px 9px 4px;flex:1;display:flex;flex-direction:column;justify-content:center;gap:5px;min-height:0}' +
        '.kp-info{width:100%;border-collapse:collapse;font-size:9.8px;table-layout:fixed}.kp-info td{padding:1px 0;vertical-align:top}.kp-info td.k{width:72px;color:#475569}.kp-info td.c{width:8px;color:#475569}.kp-info td.v{color:#0F172A;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '.kp-cred{background:#F5F8FD;border:1px solid #BFDBFE;border-radius:6px;padding:5px 8px;display:grid;gap:3px}' +
        '.kp-cred-row{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:9.2px;color:#475569}' +
        '.kp-cred-row code{font-family:Consolas,monospace;font-size:11.2px;font-weight:800;color:#1D4ED8;letter-spacing:.02em}' +
        '.kp-cred-row code.is-pass{color:#0F172A}.kp-cred-row code.is-note{font-family:inherit;font-size:9.2px;font-weight:600;font-style:italic;color:#334155}' +
        '.kp-foot{padding:4.5px 9px 5.5px;border-top:1px solid #E2E8F0;display:flex;justify-content:space-between;align-items:flex-end;gap:7px;min-height:19.5mm;flex-shrink:0}' +
        '.kp-qr-wrap{display:flex;align-items:center;gap:6px;flex:1;min-width:0}' +
        '.kp-qr{width:16mm;height:16mm;border:1px solid #CBD5E1;border-radius:4px;padding:1.2px;background:#fff;flex-shrink:0}' +
        '.kp-qr-meta{flex:1;min-width:0;display:flex;flex-direction:column;gap:1.5px}' +
        '.kp-qr-lbl{font-size:8px;font-weight:800;color:#0F275C}' +
        '.kp-left-plain{flex:1;min-width:0;display:flex;flex-direction:column;gap:2.5px}' +
        '.kp-portal{font-size:7.4px;color:#2563EB;word-break:break-all;line-height:1.2}' +
        '.kp-note{font-size:7.4px;color:#64748B;font-style:italic}' +
        '.kp-sign{text-align:center;min-width:31mm;max-width:36mm;flex-shrink:0}' +
        '.kp-sign-role{font-size:8px;color:#334155;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '.kp-sign-space{height:8.8mm}' +
        '.kp-sign-name{font-size:8.2px;font-weight:800;color:#0F172A;border-bottom:1px solid #64748B;padding-bottom:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '.kp-sign-line{margin-top:2px;border-bottom:1px solid #64748B}' +
        '.kp-sign-nip{font-size:7px;color:#475569;margin-top:1px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '.is-per-10 .kp-head{padding:4px 8px;gap:6px}' +
        '.is-per-10 .kp-logo,.is-per-10 .kp-logo-ph{width:20px;height:20px;font-size:8px}' +
        '.is-per-10 .kp-title{font-size:8.4px}.is-per-10 .kp-school{font-size:7.4px;margin-top:1px}.is-per-10 .kp-no{font-size:7.4px}' +
        '.is-per-10 .kp-body{padding:4px 8px 3px;gap:3.5px}' +
        '.is-per-10 .kp-info{font-size:8.8px}.is-per-10 .kp-info td{padding:0.6px 0}.is-per-10 .kp-info td.k{width:54px}' +
        '.is-per-10 .kp-cred{padding:3.5px 7px;gap:2px;border-radius:5px}' +
        '.is-per-10 .kp-cred-row{font-size:8.3px}.is-per-10 .kp-cred-row code{font-size:10.3px}' +
        '.is-per-10 .kp-foot{padding:3.5px 8px 4px;min-height:16mm;gap:6px}' +
        '.is-per-10 .kp-qr{width:14mm;height:14mm;padding:1px}' +
        '.is-per-10 .kp-qr-lbl{font-size:7.3px}.is-per-10 .kp-portal{font-size:6.6px;line-height:1.15;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.is-per-10 .kp-note{font-size:6.6px}' +
        '.is-per-10 .kp-sign{min-width:29mm;max-width:34mm}.is-per-10 .kp-sign-role{font-size:7.2px}.is-per-10 .kp-sign-space{height:6.2mm}.is-per-10 .kp-sign-name{font-size:7.4px}.is-per-10 .kp-sign-nip{font-size:6.4px}' +
        '@media print{body{background:#fff;padding:0}.toolbar{display:none!important}.sheet-page{box-shadow:none;margin:0;padding:0;width:100%;min-height:auto}}' +
      '</style></head><body>' +
        '<div class="toolbar">' +
          '<span><b>Lembar Cetak Kartu Peserta Ujian</b> • ' + list.length + ' siswa</span>' +
          '<div style="display:flex;gap:8px"><button class="btn-print" onclick="window.print()">Cetak / Simpan PDF</button><button class="btn-close" onclick="window.close()">Tutup</button></div>' +
        '</div>' +
        pagesHtml +
      '</body></html>'
    );
    win.document.close();
    return true;
  }

  return {
    exportTkaResultsExcel: exportTkaResultsExcel,
    exportTkaResultsPdf: exportTkaResultsPdf,
    exportTkaAnalysisPdf: exportTkaAnalysisPdf,
    exportSurveyAnalyticsExcel: exportSurveyAnalyticsExcel,
    exportSurveyAnalyticsPdf: exportSurveyAnalyticsPdf,
    exportPaketSoalDocx: exportPaketSoalDocx,
    openPrintPaketSoal: openPrintPaketSoal,
    exportPasswordSlipsPdf: exportPasswordSlipsPdf,
    exportKartuPesertaPdf: exportKartuPesertaPdf,
    openPrintKartuPeserta: openPrintKartuPeserta,
    makeQrDataUrl: makeQrDataUrl,
    downloadJson: downloadJson
  };
})();
