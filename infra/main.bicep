// Ressursene for ett miljø. Kan kjøres på nytt uten å endre data.
// Innloggingshemmeligheten settes etterpå, se docs/OPPSETT.md.
targetScope = 'resourceGroup'

@allowed(['dev', 'prod'])
param miljo string

@description('Region for Function App og lagring. Må støtte Flex Consumption.')
param location string = resourceGroup().location

@description('Region for Static Web App. Færre regioner å velge mellom.')
param swaLocation string = 'westeurope'

@allowed(['22', '24'])
param nodeVersjon string = '24'

var suffiks = take(uniqueString(resourceGroup().id, miljo), 6)
var navn = 'timeplan-${miljo}-${suffiks}'

// Innebygde roller i Azure
var roller = {
  blobEier: 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b' // Storage Blob Data Owner: kreves av Functions-verten
  ko: '974c5e8b-45b9-4653-ba55-5f855dd0fb88' // Storage Queue Data Contributor
  tabell: '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3' // Storage Table Data Contributor: vertens diagnoselogg
}

resource identitet 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: 'id-${navn}'
  location: location
}

resource lager 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: 'sttimeplan${miljo}${suffiks}'
  location: location
  kind: 'StorageV2'
  sku: { name: 'Standard_LRS' }
  properties: {
    accessTier: 'Hot'
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
  }

  resource blob 'blobServices' = {
    name: 'default'
    properties: {
      isVersioningEnabled: true
      deleteRetentionPolicy: { enabled: true, days: 30 }
      containerDeleteRetentionPolicy: { enabled: true, days: 30 }
    }
    resource data 'containers' = { name: 'timeplan' }
    resource pakker 'containers' = { name: 'app-pakker' }
  }
}

resource tildelinger 'Microsoft.Authorization/roleAssignments@2022-04-01' = [for rolle in items(roller): {
  name: guid(lager.id, identitet.id, rolle.value)
  scope: lager
  properties: {
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', rolle.value)
    principalId: identitet.properties.principalId
    principalType: 'ServicePrincipal'
  }
}]

resource logg 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-${navn}'
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

resource innsikt 'Microsoft.Insights/components@2020-02-02' = {
  name: 'appi-${navn}'
  location: location
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logg.id
  }
}

resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: 'plan-${navn}'
  location: location
  kind: 'functionapp'
  sku: { tier: 'FlexConsumption', name: 'FC1' }
  properties: { reserved: true }
}

resource api 'Microsoft.Web/sites@2024-04-01' = {
  name: 'func-${navn}'
  location: location
  kind: 'functionapp,linux'
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: { '${identitet.id}': {} }
  }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: { minTlsVersion: '1.2' }
    functionAppConfig: {
      deployment: {
        storage: {
          type: 'blobContainer'
          value: '${lager.properties.primaryEndpoints.blob}${lager::blob::pakker.name}'
          authentication: {
            type: 'UserAssignedIdentity'
            userAssignedIdentityResourceId: identitet.id
          }
        }
      }
      scaleAndConcurrency: { maximumInstanceCount: 40, instanceMemoryMB: 2048 }
      runtime: { name: 'node', version: nodeVersjon }
    }
  }
  dependsOn: [tildelinger]

  resource innstillinger 'config' = {
    name: 'appsettings'
    properties: {
      MILJO: miljo
      STORAGE_ACCOUNT_NAME: lager.name
      AZURE_CLIENT_ID: identitet.properties.clientId
      AzureWebJobsStorage__accountName: lager.name
      AzureWebJobsStorage__credential: 'managedidentity'
      AzureWebJobsStorage__clientId: identitet.properties.clientId
      APPLICATIONINSIGHTS_CONNECTION_STRING: innsikt.properties.ConnectionString
    }
  }
}

resource swa 'Microsoft.Web/staticSites@2024-04-01' = {
  name: 'swa-${navn}'
  location: swaLocation
  sku: { name: 'Standard', tier: 'Standard' } // Standard kreves for lenket API og egne roller
  properties: {
    allowConfigFileUpdates: true
    stagingEnvironmentPolicy: 'Disabled'
  }

  // Lenkingen gjør at Function App-en bare tar imot kall gjennom SWA-en.
  resource lenke 'linkedBackends' = {
    name: 'api'
    properties: {
      backendResourceId: api.id
      region: location
    }
    dependsOn: [api::innstillinger]
  }
}

output swaNavn string = swa.name
output swaAdresse string = 'https://${swa.properties.defaultHostname}'
output apiNavn string = api.name
output apiAdresse string = 'https://${api.properties.defaultHostName}'
output lagerNavn string = lager.name
