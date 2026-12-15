// Windows 11 ARM64 golden image for VMware Fusion. Run it through `winvm build`, which passes the edition
// settings (vars/*.pkrvars.hcl), the output directory, and the secrets as PKR_VAR_* so they stay out of files.

packer {
  required_version = ">= 1.16.0"
  required_plugins {
    vmware = {
      version = "~> 2.1"
      source  = "github.com/hashicorp/vmware"
    }
  }
}

variable "iso_directory" {
  type = string
}

variable "iso_file" {
  type = string
}

variable "iso_checksum" {
  type = string
}

variable "output_directory" {
  type = string
}

// The vmxnet3 driver (.inf/.sys/.cat) taken out of Fusion's drivers-arm64.zip
variable "drivers_directory" {
  type = string
}

variable "admin_password" {
  type      = string
  sensitive = true
}

variable "user_password" {
  type      = string
  sensitive = true
}

variable "ssh_public_key" {
  type = string
}

variable "image_name" {
  type = string
}

variable "user_name" {
  type    = string
  default = "winvm"
}

variable "locale" {
  type = string
}

variable "time_zone" {
  type = string
}

variable "headless" {
  type    = bool
  default = true
}

variable "windows_update" {
  type    = bool
  default = true
}

variable "vmware_tools_url" {
  type    = string
  default = "https://packages-prod.broadcom.com/tools/releases/latest/windows/arm/VMware-tools-13.1.10-25901045-arm.exe"
}

locals {
  unattend_vars = {
    admin_password = var.admin_password
    user_name      = var.user_name
    user_password  = var.user_password
    image_name     = var.image_name
    locale         = var.locale
    time_zone      = var.time_zone
  }
  windows_update_env = {
    WINVM_WINDOWS_UPDATE = var.windows_update ? "true" : "false"
  }
}

source "vmware-iso" "win11" {
  vm_name          = "win11-golden"
  output_directory = var.output_directory
  headless         = var.headless

  // Fusion 26H1's own hardware version. With the plugin's default (21), opening a VM in Fusion asks to
  // upgrade it, and `vmrun start ... gui` fails with "Cannot connect" while that dialog waits.
  version              = "22"
  guest_os_type        = "arm-windows11-64"
  firmware             = "efi"
  cpus                 = 4
  memory               = 8192
  disk_size            = 65536
  disk_adapter_type    = "nvme"
  disk_type_id         = "0"
  cdrom_adapter_type   = "sata"
  network              = "nat"
  network_adapter_type = "vmxnet3"
  usb                  = true
  vmx_data = {
    "sata1.present"           = "TRUE"
    "usb_xhci.present"        = "TRUE"
    "ethernet0.pciSlotNumber" = "160"
    "tools.upgrade.policy"    = "manual"
  }

  iso_url      = "${var.iso_directory}/${var.iso_file}"
  iso_checksum = var.iso_checksum
  cd_label     = "WINVM"
  cd_content = {
    "autounattend.xml" = templatefile("${path.root}/boot/autounattend.xml.pkrtpl", local.unattend_vars)
    "first-logon.ps1"  = file("${path.root}/boot/first-logon.ps1")
  }
  cd_files = ["${var.drivers_directory}/*"]

  // The Arm64 ISO stops at "Press any key to boot from CD or DVD", so press Enter right after power-on
  boot_wait    = "1s"
  boot_command = ["<enter><wait><enter><wait><enter><wait><enter>"]

  communicator = "ssh"
  ssh_username = "Administrator"
  ssh_password = var.admin_password
  // Windows setup plus first-logon.ps1 take 10-15 minutes. first-logon.ps1 holds its window open with the
  // error on failure, so read the console over VNC rather than waiting out this timeout.
  ssh_timeout = "60m"

  // sysprep generalizes and powers off. /generalize removes the NIC and drops SSH, so it runs here and not
  // as a provisioner. If it fails, the VM does not power off and the build stops at shutdown_timeout.
  // It runs as a task (prepare-sysprep.ps1), outside this SSH session: sshd kills the session's processes.
  shutdown_command = "schtasks /run /tn winvm-sysprep"
  shutdown_timeout = "30m"
  snapshot_name    = "sealed"
}

build {
  sources = ["source.vmware-iso.win11"]

  provisioner "powershell" {
    pause_before = "30s"
    script       = "${path.root}/scripts/install-vmware-tools.ps1"
    env = {
      VMWARE_TOOLS_URL = var.vmware_tools_url
    }
  }

  provisioner "windows-restart" {
    restart_timeout = "15m"
  }

  provisioner "powershell" {
    script = "${path.root}/scripts/configure.ps1"
    env = {
      WINVM_SSH_PUBLIC_KEY = var.ssh_public_key
    }
  }

  // Windows Update in three passes with a restart after each: an update can depend on one that needs a
  // restart first (servicing stack, then the cumulative update). A pass with nothing left is quick.
  provisioner "powershell" {
    script = "${path.root}/scripts/windows-update.ps1"
    env    = local.windows_update_env
  }

  provisioner "windows-restart" {
    restart_timeout = "30m"
    // Finishing an update can restart Windows once more after it comes back. Wait until no restart is pending,
    // or the next pass starts on a machine that is about to go down.
    check_registry = true
  }

  provisioner "powershell" {
    script = "${path.root}/scripts/windows-update.ps1"
    env    = local.windows_update_env
  }

  provisioner "windows-restart" {
    restart_timeout = "30m"
    // Finishing an update can restart Windows once more after it comes back. Wait until no restart is pending,
    // or the next pass starts on a machine that is about to go down.
    check_registry = true
  }

  provisioner "powershell" {
    script = "${path.root}/scripts/windows-update.ps1"
    env    = local.windows_update_env
  }

  provisioner "windows-restart" {
    restart_timeout = "30m"
    // Finishing an update can restart Windows once more after it comes back. Wait until no restart is pending,
    // or the next pass starts on a machine that is about to go down.
    check_registry = true
  }

  provisioner "powershell" {
    script = "${path.root}/scripts/cleanup.ps1"
  }

  provisioner "file" {
    content     = templatefile("${path.root}/sysprep/unattend.xml.pkrtpl", local.unattend_vars)
    destination = "C:/Windows/System32/Sysprep/winvm-unattend.xml"
  }

  provisioner "powershell" {
    script = "${path.root}/scripts/prepare-sysprep.ps1"
  }
}
