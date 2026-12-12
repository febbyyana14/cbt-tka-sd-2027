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
    doc.text('Laporan Survei Karakter & Rapor Pendidikan Sekolah', 14, 18);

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

  function exportPasswordSlipsPdf(slips, schoolName, title) {
    var headers = ['No', 'Username / NISN', 'Nama Lengkap', 'Kelas', 'Sandi Sementara (Sekali Pakai)'];
    var body = (slips || []).map(function (s, idx) {
      return [idx + 1, s.username_nisn, s.nama_lengkap, s.kelas_rombel || '-', s.oneTimeTempPassword || s.temp_password];
    });
    exportPdfTable(
      'Slip_Sandi_Sementara_CBT_TKA_2027.pdf',
      title || 'Slip Kata Sandi Sementara (Wajib Ganti Saat Login Pertama)',
      (schoolName || 'CBT TKA SD 2027') + ' • Rahasia - Segera bagikan kepada pengguna terkait',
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

  return {
    exportTkaResultsExcel: exportTkaResultsExcel,
    exportTkaResultsPdf: exportTkaResultsPdf,
    exportSurveyAnalyticsExcel: exportSurveyAnalyticsExcel,
    exportSurveyAnalyticsPdf: exportSurveyAnalyticsPdf,
    exportPasswordSlipsPdf: exportPasswordSlipsPdf,
    downloadJson: downloadJson
  };
})();
