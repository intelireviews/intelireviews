# Azure AI Resources Cleanup

The following Azure AI resources were identified in your subscription. To stop billing and remove them, run these commands.

## Resources Found

| Type | Name | Resource Group | Location |
|------|------|----------------|----------|
| Cognitive Services | inteliplanning-resource | rg-Inteliplanning | eastus2 |
| Cognitive Services (OpenAI) | inteliplanning-openai | rg-Inteliplanning | eastus2 |
| Azure AI Search | inteliplanning | inteliplanning | centralus |
| Bot Service | Inteliplanning | inteliplanning | global |

## Delete Commands

Run these in Azure CLI (after `az login`):

```powershell
# 1. Delete Azure AI Search (if not already deleted)
az search service delete --name inteliplanning --resource-group inteliplanning --yes

# 2. Delete Bot Service (if not already deleted)
az bot delete --name Inteliplanning --resource-group inteliplanning

# 3. Cognitive Services accounts have nested "projects" - delete those first via Azure Portal:
#    - Go to https://portal.azure.com
#    - Navigate to inteliplanning-resource (and inteliplanning-openai)
#    - Delete any projects (e.g. "inteliplanning", "inteliplanning-openai-project") under each account
#    - Then run:
az cognitiveservices account delete --name inteliplanning-resource --resource-group rg-Inteliplanning
az cognitiveservices account delete --name inteliplanning-openai --resource-group rg-Inteliplanning
```

**Note:** Deleting these resources is irreversible. Ensure you have backups of any data you need before running these commands.

## Alternative: Delete Entire Resource Groups

If the resource groups `rg-Inteliplanning` and `inteliplanning` contain only AI-related resources, you can delete the whole groups:

```powershell
az group delete --name rg-Inteliplanning --yes --no-wait
az group delete --name inteliplanning --yes --no-wait
```

**Warning:** This removes ALL resources in those groups, not just AI services. Verify contents first with:

```powershell
az resource list --resource-group rg-Inteliplanning --output table
az resource list --resource-group inteliplanning --output table
```
