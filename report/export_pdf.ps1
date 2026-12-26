param(
    [string]$Docx = "C:\Users\adity\OneDrive\Desktop\6-dof\report\Project_Report.docx",
    [string]$Pdf  = "C:\Users\adity\OneDrive\Desktop\6-dof\report\Project_Report.pdf"
)
$ErrorActionPreference = "Stop"
$word = New-Object -ComObject Word.Application
$word.Visible = $false
$word.DisplayAlerts = 0
try {
    $doc = $word.Documents.Open($Docx, $false, $false)
    # Three passes: pass 1 resolves the SEQ fields, pass 2 rebuilds the
    # list of figures/tables with the resolved numbers, pass 3 settles the
    # page numbers after any reflow.
    for ($i = 0; $i -lt 3; $i++) {
        $doc.Fields.Update() | Out-Null
        for ($j = 1; $j -le $doc.TablesOfFigures.Count; $j++) {
            $doc.TablesOfFigures.Item($j).Update() | Out-Null
        }
        for ($j = 1; $j -le $doc.TablesOfContents.Count; $j++) {
            $doc.TablesOfContents.Item($j).Update() | Out-Null
        }
        $doc.Repaginate()
    }
    $doc.Save()
    $pages = $doc.ComputeStatistics(2)
    $words = $doc.ComputeStatistics(0)
    $doc.ExportAsFixedFormat($Pdf, 17) | Out-Null
    Write-Output "PAGES=$pages"
    Write-Output "WORDS=$words"
    $doc.Close(0)
} finally {
    $word.Quit()
    [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
}
