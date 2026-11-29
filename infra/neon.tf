resource "neon_project" "grindlab" {
  name          = "grindlab"
  org_id        = var.neon_org_id
  region_id     = var.neon_region_id
  pg_version    = 17
  database_name = "grindlab"
  database_user = "grindlab_owner"

  # Neon retains the default, protected primary endpoint. Autoscaling is left
  # to Neon's serverless defaults; there is no separate Open Wearables database.
  # Role passwords are read ephemerally by a later provider integration step,
  # rather than persisted in terraform.tfstate or this source file.
  primary_compute = {
    provisioner = "k8s-neonvm"
  }

  branch = {
    name = "production"
  }

  history_retention_seconds = 21600

  lifecycle {
    prevent_destroy = true
  }
}
