# Azure cleanup: list and optionally remove unused subscriptions/resources to reduce cost
# Run: .\scripts\azure-cleanup-unused-subscriptions.ps1
# Add -Delete to actually remove (use with caution)

param(
    [switch]$Delete = $false
)

$ErrorActionPreference = "Continue"
$subscriptionId = (az account show --query id -o tsv 2>$null)
if (-not $subscriptionId) {
    Write-Host "Not logged in to Azure. Run: az login" -ForegroundColor Red
    exit 1
}

Write-Host "`n=== Azure subscription cleanup audit ===" -ForegroundColor Cyan
Write-Host "Subscription: $subscriptionId"
Write-Host "Delete mode: $Delete`n"

# 1. Event Grid event subscriptions (can incur cost)
Write-Host "--- Event Grid event subscriptions ---" -ForegroundColor Yellow
$locations = @("eastus", "eastus2", "centralus", "westus2", "global")
foreach ($loc in $locations) {
    $subs = az eventgrid event-subscription list --location $loc --query "[].{Name:name, Topic:topic, Destination:destination.endpointBaseUrl}" -o json 2>$null | ConvertFrom-Json
    if ($subs -and $subs.Count -gt 0) {
        foreach ($s in $subs) {
            Write-Host "  Found: $($s.Name) (topic: $($s.Topic))"
            if ($Delete) {
                Write-Host "    Deleting..." -ForegroundColor Red
                az eventgrid event-subscription delete --name $s.Name --yes 2>$null
            }
        }
    }
}
Write-Host "  (none found)" -ForegroundColor Gray

# 2. Event Grid system topics
Write-Host "`n--- Event Grid system topics ---" -ForegroundColor Yellow
$systemTopics = az eventgrid system-topic list --query "[].{Name:name, ResourceGroup:resourceGroup, Location:location}" -o json 2>$null | ConvertFrom-Json
if ($systemTopics -and $systemTopics.Count -gt 0) {
    foreach ($t in $systemTopics) {
        Write-Host "  $($t.Name) (RG: $($t.ResourceGroup))"
        if ($Delete) {
            az eventgrid system-topic delete --name $t.Name --resource-group $t.ResourceGroup --yes 2>$null
        }
    }
} else {
    Write-Host "  (none found)" -ForegroundColor Gray
}

# 3. Service Bus topic subscriptions (list namespaces first)
Write-Host "`n--- Service Bus topic subscriptions ---" -ForegroundColor Yellow
$sbNamespaces = az servicebus namespace list --query "[].{Name:name, ResourceGroup:resourceGroup}" -o json 2>$null | ConvertFrom-Json
if ($sbNamespaces -and $sbNamespaces.Count -gt 0) {
    foreach ($ns in $sbNamespaces) {
        $topics = az servicebus topic list --namespace-name $ns.Name --resource-group $ns.ResourceGroup --query "[].name" -o tsv 2>$null
        foreach ($topic in $topics) {
            $subs = az servicebus topic subscription list --namespace-name $ns.Name --resource-group $ns.ResourceGroup --topic-name $topic --query "[].name" -o tsv 2>$null
            foreach ($sub in $subs) {
                Write-Host "  $ns.Name / $topic / $sub"
                if ($Delete) {
                    az servicebus topic subscription delete --namespace-name $ns.Name --resource-group $ns.ResourceGroup --topic-name $topic --name $sub 2>$null
                }
            }
        }
    }
} else {
    Write-Host "  (no Service Bus namespaces)" -ForegroundColor Gray
}

# 4. Resource groups (show empty or low-usage)
Write-Host "`n--- Resource groups ---" -ForegroundColor Yellow
$rgs = az group list --query "[].{Name:name, Location:location}" -o json 2>$null | ConvertFrom-Json
foreach ($rg in $rgs) {
    $count = (az resource list --resource-group $rg.Name --query "length(@)" -o tsv 2>$null)
    Write-Host "  $($rg.Name) ($($rg.Location)): $count resources"
}

Write-Host "`n=== Done ===" -ForegroundColor Cyan
if (-not $Delete) {
    Write-Host "To delete found items, re-run with: -Delete" -ForegroundColor Magenta
}
