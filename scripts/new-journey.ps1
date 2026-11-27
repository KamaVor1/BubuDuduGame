param(
    [ValidateSet('rehearsal', 'gift')] [string] $Kind = 'rehearsal',
    [string] $WifiAddress,
    [ValidateRange(1, 65535)] [int] $Port = 5173
)
$ErrorActionPreference = 'Stop'
if (-not $WifiAddress) {
    $wireless = Get-NetAdapter -Physical | Where-Object {
        $_.Status -eq 'Up' -and $_.NdisPhysicalMedium -in @(1, 9, 'WirelessLan', 'Native802_11', 'Native 802.11')
    }
    $addresses = @($wireless | ForEach-Object {
        Get-NetIPAddress -InterfaceIndex $_.ifIndex -AddressFamily IPv4 |
            Where-Object { $_.AddressState -eq 'Preferred' -and $_.IPAddress -notlike '169.254.*' }
    })
    if ($addresses.Count -ne 1) { throw 'Specify the computer LAN IPv4 address using -WifiAddress.' }
    $WifiAddress = $addresses[0].IPAddress
}
$journeyId = [Guid]::NewGuid().ToString()
Write-Verbose "Issued a new $Kind link."
"http://${WifiAddress}:${Port}/?journey=$journeyId"
