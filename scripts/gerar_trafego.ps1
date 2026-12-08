# Gera trafego continuo no PapelLog para alimentar o dashboard do Grafana.
# Uso:   powershell -ExecutionPolicy Bypass -File scripts\gerar_trafego.ps1
# Parar: Ctrl+C
param(
    [string]$Base = 'http://localhost:8000',
    [int]$IntervaloMs = 200
)

# Mistura de rotas: maioria com sucesso, algumas 3xx/4xx para os paineis de status e erros.
$rotas = @(
    '/web/login/', '/web/login/', '/web/login/', '/web/login/',
    '/web/dashboard/', '/web/produtos/', '/web/vendas/',
    '/clientes', '/produtos',
    '/pagina-que-nao-existe/'
)

Write-Host "Gerando trafego em $Base (Ctrl+C para parar)..."
$total = 0
$porStatus = @{}

while ($true) {
    $rota = Get-Random -InputObject $rotas
    try {
        $resposta = Invoke-WebRequest "$Base$rota" -UseBasicParsing -MaximumRedirection 0 -TimeoutSec 5 -ErrorAction Stop
        $status = [int]$resposta.StatusCode
    } catch {
        if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode } else { $status = 0 }
    }

    $total++
    $porStatus[$status] = 1 + [int]$porStatus[$status]
    if ($total % 50 -eq 0) {
        $resumo = ($porStatus.GetEnumerator() | Sort-Object Name | ForEach-Object { "$($_.Name)=$($_.Value)" }) -join '  '
        Write-Host ("{0} requisicoes  |  {1}" -f $total, $resumo)
    }
    Start-Sleep -Milliseconds $IntervaloMs
}
