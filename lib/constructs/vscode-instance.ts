import { Construct } from "constructs";
import * as cdk from "aws-cdk-lib";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as iam from "aws-cdk-lib/aws-iam";

export interface VSCodeInstanceProps {
  vpc: ec2.IVpc;
  securityGroup: ec2.ISecurityGroup;
  instanceType: ec2.InstanceType;
  instanceNumber: number;
  volume: number;
  nvm: string;
  node: string;
}

export class VSCodeInstance extends Construct {
  public readonly instanceId: string;
  public readonly instancePublicIp: string;
  public readonly passwordParameterName: string;

  constructor(scope: Construct, id: string, props: VSCodeInstanceProps) {
    super(scope, id);

    const { vpc, securityGroup, instanceNumber, volume, nvm, node } = props;

    const region = cdk.Stack.of(this).region;
    this.passwordParameterName = `/vscode-on-ec2/instance-${instanceNumber}/password`;

    // ハンズオン参加者が AWS リソースを自由に操作できるよう、管理者相当の権限を付与。
    // SSM (Session Manager) はトラブルシューティング用の裏口として残す。
    const role = new iam.Role(this, "InstanceRole", {
      assumedBy: new iam.ServicePrincipal("ec2.amazonaws.com"),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          "AmazonSSMManagedInstanceCore"
        ),
      ],
    });
    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ["*"],
        resources: ["*"],
      })
    );

    const host = new ec2.Instance(this, `VSCodeHost${instanceNumber}`, {
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      associatePublicIpAddress: true,
      instanceType: props.instanceType,
      machineImage: ec2.MachineImage.latestAmazonLinux2023(),
      securityGroup,
      role,
      //
      // To confirm the device name
      // ```
      // aws ec2 describe-images --region ap-northeast-1 --image-ids ami-0506f0f56e3a057a4
      // ```
      //
      blockDevices: [
        {
          deviceName: "/dev/xvda",
          volume: ec2.BlockDeviceVolume.ebs(volume, { encrypted: true }),
        },
      ],
      userDataCausesReplacement: true,
    });

    host.addUserData(
      `# https://github.com/amazonlinux/amazon-linux-2023/issues/397
# Known issue: dnf cache directory may not exist during initial setup
# Workaround: wait and clean cache before installation
sleep 20
dnf clean all

dnf install -y git openssl jq

# ---- code-server (password-authenticated VS Code in the browser) ----
export HOME=/root
curl -fsSL https://code-server.dev/install.sh | sh

# Generate an individual password for this instance and store it in
# SSM Parameter Store so that the administrator can retrieve it via info.sh
PASSWORD=$(openssl rand -hex 8)
aws ssm put-parameter \\
  --region ${region} \\
  --name "${this.passwordParameterName}" \\
  --value "$PASSWORD" \\
  --type SecureString \\
  --overwrite

mkdir -p /home/ec2-user/.config/code-server
cat <<CONFIG_EOF > /home/ec2-user/.config/code-server/config.yaml
bind-addr: 0.0.0.0:8443
auth: password
password: $PASSWORD
cert: true
CONFIG_EOF
chown -R ec2-user:ec2-user /home/ec2-user/.config

systemctl enable --now code-server@ec2-user

# ---- Development tools ----

# Install Node.js
sudo -u ec2-user -i <<'NODE_EOF'
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v${nvm}/install.sh | bash
source .bashrc
nvm install ${node}
nvm use ${node}

# Install AWS CDK globally
npm install -g aws-cdk
NODE_EOF

# Update AWS CLI to latest version (package name differs across AL2023 releases)
dnf update -y awscli-2 || dnf update -y awscli || true

# Install Docker & Docker Compose
dnf install -y docker
systemctl enable docker
systemctl start docker
usermod -aG docker ec2-user

# Install Docker Compose V2
DOCKER_COMPOSE_VERSION=$(curl -s https://api.github.com/repos/docker/compose/releases/latest | grep 'tag_name' | cut -d '"' -f 4)
mkdir -p /usr/local/lib/docker/cli-plugins
curl -SL "https://github.com/docker/compose/releases/download/\${DOCKER_COMPOSE_VERSION}/docker-compose-linux-x86_64" -o /usr/local/lib/docker/cli-plugins/docker-compose
chmod +x /usr/local/lib/docker/cli-plugins/docker-compose

# Install pip
dnf install -y python3-pip
python3 -m pip install --upgrade pip

# Setup PATH for all users (system-wide)
tee /etc/profile.d/custom-path.sh > /dev/null <<'PROFILE_EOF'
export PATH=$PATH:/usr/local/bin
PROFILE_EOF
chmod +x /etc/profile.d/custom-path.sh

# Setup PATH for ec2-user's local bin
echo 'export PATH=$PATH:$HOME/.local/bin' >> /home/ec2-user/.bashrc
chown ec2-user:ec2-user /home/ec2-user/.bashrc

# Install AWS SAM CLI as ec2-user
sudo -u ec2-user bash <<'SAM_EOF'
export PATH=$PATH:$HOME/.local/bin
pip3 install --user aws-sam-cli
SAM_EOF

# Install Terraform
dnf install -y dnf-plugins-core
dnf config-manager --add-repo https://rpm.releases.hashicorp.com/AmazonLinux/hashicorp.repo
dnf install -y terraform`
    );

    this.instanceId = host.instanceId;
    this.instancePublicIp = host.instancePublicIp;
  }
}
