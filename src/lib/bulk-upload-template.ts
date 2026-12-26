import * as XLSX from "xlsx";

export function downloadBulkUploadSampleXlsx(): void {
  const rows = [
    ["Name", "WhatsApp Number", "Email ID"],
    ["Rahul Sharma", "919876543210", "rahul@example.com"],
    ["Priya Verma", "919123456789", "priya@example.com"],
  ];

  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  worksheet["!cols"] = [{ wch: 24 }, { wch: 20 }, { wch: 28 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Leads");
  XLSX.writeFile(workbook, "outline-bulk-upload-template.xlsx");
}
