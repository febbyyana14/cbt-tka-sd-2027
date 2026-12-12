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

  function exportSurveyAnalyticsExcel(analytics) {
    var rows = (analytics.pertanyaan || []).map(function (q) {
      return {
        No: q.nomor_urut,
        Dimensi: q.dimensi_aspek,
        Tipe: q.tipe_pertanyaan,
        Pertanyaan: q.teks_pertanyaan,
        Total_Respon: q.total_respon,
        Rata_Rata_Skala: q.rata_rata_skala !== null ? q.rata_rata_skala : '-',
        Ringkasan_Distribusi: JSON.stringify(q.distribusi || {})
      };
    });
    exportExcel('Laporan_Survei_Lingkungan_Belajar.xlsx', 'Analisis_Survei', rows);
  }

  function exportSurveyAnalyticsPdf(analytics, schoolName) {
    var s = analytics.survei || {};
    var headers = ['No', 'Dimensi', 'Tipe', 'Pertanyaan', 'Respon', 'Rata-rata / Ringkasan'];
    var body = (analytics.pertanyaan || []).map(function (q) {
      var ringkas = q.rata_rata_skala !== null
        ? ('Skor: ' + q.rata_rata_skala)
        : Object.keys(q.distribusi || {}).map(function (k) { return k + ': ' + q.distribusi[k]; }).join(', ');
      return [q.nomor_urut, q.dimensi_aspek, q.tipe_pertanyaan, q.teks_pertanyaan, q.total_respon, ringkas || (q.isian ? q.isian.length + ' isian' : '-')];
    });
    exportPdfTable(
      'Laporan_Survei_Lingkungan_Belajar.pdf',
      'Laporan Analisis Survei Lingkungan Belajar (Terisolasi)',
      (schoolName || '') + ' • ' + (s.judul_survei || '') + ' • Total Selesai: ' + (s.total_responden_selesai || 0),
      headers,
      body
    );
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
