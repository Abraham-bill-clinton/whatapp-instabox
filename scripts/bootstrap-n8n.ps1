# Idempotently imports, links Postgres credentials, and publishes all 4 n8n workflows.
$ErrorActionPreference = "Stop"

$credRow = 'SELECT id, name FROM credentials_entity WHERE type = ''postgres'' LIMIT 1;' | docker exec -i wa_postgres psql -t -A -U automation -d n8n
if (-not $credRow) {
    Write-Error "No Postgres credential found in n8n. Create one in n8n UI first."
    exit 1
}

$parts = $credRow.Trim().Split('|')
$credId = $parts[0]
$credName = $parts[1]
Write-Host "Using n8n Postgres credential: $credName ($credId)"

$workflows = @(
    "01-ai-auto-reply.json",
    "02-company-status-scheduler.json",
    "03-group-broadcaster.json",
    "04-error-logger.json"
)

foreach ($wf in $workflows) {
    Write-Host "Importing $wf..."
    docker exec wa_n8n n8n import:workflow --input="/home/node/.n8n/workflows/$wf"
}

$sql = @"
UPDATE workflow_entity SET nodes = replace(replace(nodes::text, 'app-postgres', '$credId'), 'App PostgreSQL', '$credName')::json;
UPDATE workflow_history SET nodes = replace(replace(nodes::text, 'app-postgres', '$credId'), 'App PostgreSQL', '$credName')::json;
"@
$sql | docker exec -i wa_postgres psql -U automation -d n8n

$ids = 'SELECT id FROM workflow_entity;' | docker exec -i wa_postgres psql -t -A -U automation -d n8n
foreach ($id in $ids) {
    if ($id.Trim()) {
        docker exec wa_n8n n8n publish:workflow --id=$($id.Trim())
    }
}

docker restart wa_n8n
Write-Host "n8n bootstrap complete."
