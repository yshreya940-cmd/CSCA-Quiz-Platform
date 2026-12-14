#!/usr/bin/env bash
# Run in Google Cloud Shell while signed in as a CSCA project administrator.
# Creates a dedicated inference-only identity; never prints credential contents.
(
set -euo pipefail
umask 077
csca_project='csca-512901'
csca_billing='billingAccounts/019D31-A6A70C-317E5C'
csca_identity="csca-tutor@${csca_project}.iam.gserviceaccount.com"
csca_role='cscaTutorModelCaller'
csca_key_file="${HOME}/csca-tutor-vertex.json"

test "$(gcloud billing projects describe "$csca_project" --format='value(billingAccountName)')" = "$csca_billing" || {
  printf '%s\n' 'Stopped: CSCA is not linked to the expected trial billing account.' >&2
  exit 1
}
gcloud services enable aiplatform.googleapis.com --project="$csca_project"
if ! gcloud iam service-accounts describe "$csca_identity" --project="$csca_project" >/dev/null 2>&1; then
  gcloud iam service-accounts create csca-tutor --project="$csca_project" --display-name='CSCA tutor model access'
fi
if ! gcloud iam roles describe "$csca_role" --project="$csca_project" >/dev/null 2>&1; then
  gcloud iam roles create "$csca_role" --project="$csca_project" --title='CSCA tutor model caller' \
    --permissions='aiplatform.endpoints.predict,serviceusage.services.use' --stage=GA
fi
gcloud iam roles describe "$csca_role" --project="$csca_project" --format=json | python3 -c '
import json,sys
r=json.load(sys.stdin)
assert not r.get("deleted"), "Stopped: the tutor role is deleted."
assert set(r["includedPermissions"])=={"aiplatform.endpoints.predict","serviceusage.services.use"}, "Stopped: the existing tutor role has unexpected permissions."
'
gcloud projects add-iam-policy-binding "$csca_project" --member="serviceAccount:${csca_identity}" \
  --role="projects/${csca_project}/roles/${csca_role}" --condition=None --quiet >/dev/null
if [ ! -s "$csca_key_file" ]; then
  gcloud iam service-accounts keys create "$csca_key_file" --iam-account="$csca_identity" --project="$csca_project"
fi
python3 -c '
import json,sys
with open(sys.argv[1]) as f: data=json.load(f)
assert data.get("type")=="service_account" and data.get("project_id")=="csca-512901", "Unexpected credential project."
assert data.get("client_email")=="csca-tutor@csca-512901.iam.gserviceaccount.com", "Unexpected credential identity."
' "$csca_key_file"
printf '%s\n' 'CSCA model-only identity is ready. Downloading csca-tutor-vertex.json; keep this file private.'
cloudshell download "$csca_key_file"
)
