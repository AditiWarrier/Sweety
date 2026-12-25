# Doctor access

Run `npm run db:init` from server before starting the updated API. Existing users become patients.
Only a trusted database operator should provision a verified doctor. Use a new email and a private,
unique password. In PowerShell, from server:

```powershell
$credential = Get-Credential -UserName "doctor@example.org" -Message "Enter the new doctor's password"
try {
  $env:DOCTOR_PASSWORD = $credential.GetNetworkCredential().Password
  npm run db:doctor -- "Doctor Name" $credential.UserName
} finally {
  Remove-Item Env:DOCTOR_PASSWORD -ErrorAction SilentlyContinue
  Remove-Variable credential
}
```

Existing accounts are never promoted. Patients grant or revoke access from Doctor Access.
Access covers all dates, including future additions. Revocation blocks subsequent requests.
Previously displayed data cannot be recalled.

Use `npm run db:seed` only in a demonstration database. Both demo passwords are public.
The seed grants Sweety Doctor access to Sweety Demo only when creating that doctor.
If revoked, sign in as Sweety Demo to grant access again. Never share real data with the demo doctor.
