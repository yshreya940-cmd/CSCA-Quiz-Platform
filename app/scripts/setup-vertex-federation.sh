#!/usr/bin/env bash
# Run in the owner's Google Cloud Shell. All key material here is public.
# No organization policies or service-account private keys are changed.
(
set -euo pipefail
csca_project='csca-512901'
csca_number="$(gcloud projects describe "$csca_project" --format='value(projectNumber)')"
test "$csca_number" = '498627411472' || { echo 'Unexpected CSCA project number.'; exit 1; }
gcloud services enable aiplatform.googleapis.com iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com --project="$csca_project"
cat > "$HOME/csca-wif-public.json" <<'CSCA_PUBLIC'
{"keys":[{"kty":"RSA","alg":"RS256","use":"sig","kid":"csca-vertex-20261027","n":"kMz5KbxbTQhzQozgCKAsGWiVTicNaB63il53ZpqY1GoQSOLHXmgdWoeZwijPMuCOQZLOZbg0x0Nh7flX9Zk7gCH7d1g8QF1TweVB4Hf6GHjWC7tdjz_0oGawBJ1sygrRPxKX7dnlKYwAqYsdcELnH1dr3Nyx3h4PUrVDv4OJ-zctml9suHR-ArF0DsSw9AO5rFA8jIF8BwZ-_SasCZHt8vxDqyzD0FgmQRksoCuiYIp2b8Ilk8JfP_D8UuiakHEzQ9XUnbleiASLcl0lkfZybwaUmCtOu4P9rs9Zer6zwD9j2L0rhWo3dKMeL7Ji1qDyEnTvOX6Mzg-SneQeykFxxQ","e":"AQAB"}]}
CSCA_PUBLIC
if ! gcloud iam workload-identity-pools describe csca-practice --project="$csca_project" --location=global >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create csca-practice --project="$csca_project" --location=global --display-name='CSCA DigitalOcean'
fi
if ! gcloud iam workload-identity-pools providers describe droplet --project="$csca_project" --location=global --workload-identity-pool=csca-practice >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers create-oidc droplet \
    --project="$csca_project" --location=global --workload-identity-pool=csca-practice \
    --issuer-uri='https://csca.applyforchina.com' --attribute-mapping='google.subject=assertion.sub' \
    --attribute-condition="assertion.sub=='droplet-458632561'" --jwk-json-path="$HOME/csca-wif-public.json"
fi
gcloud iam workload-identity-pools providers describe droplet --project="$csca_project" --location=global --workload-identity-pool=csca-practice --format=json | python3 -c '
import json,sys,os
p=json.load(sys.stdin)
assert p["oidc"]["issuerUri"]=="https://csca.applyforchina.com", "Unexpected issuer"
assert p["attributeMapping"]=={"google.subject":"assertion.sub"}, "Unexpected mapping"
assert p["attributeCondition"]=="assertion.sub==\x27droplet-458632561\x27", "Unexpected subject condition"
assert not p.get("disabled"), "Provider is disabled"
with open(os.path.expanduser("~/csca-wif-public.json")) as f: expected=json.load(f)
assert json.loads(p["oidc"]["jwksJson"])==expected, "Unexpected public verification key"
'
gcloud iam service-accounts add-iam-policy-binding "csca-tutor@${csca_project}.iam.gserviceaccount.com" \
  --project="$csca_project" --role=roles/iam.workloadIdentityUser \
  --member="principal://iam.googleapis.com/projects/${csca_number}/locations/global/workloadIdentityPools/csca-practice/subject/droplet-458632561" --quiet >/dev/null
echo 'CSCA_FEDERATION_READY'
)
