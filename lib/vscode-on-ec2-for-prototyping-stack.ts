import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import { VSCodeInstance } from "./constructs/vscode-instance";

export class VscodeOnEc2ForPrototypingStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const paramVolume: number = this.node.tryGetContext("volume")!;
    const paramNvm: string = this.node.tryGetContext("nvm")!;
    const paramNode: string = this.node.tryGetContext("node")!;
    const instanceCount: number = Number(
      this.node.tryGetContext("instanceCount") ?? 2
    );
    const allowedCidr: string =
      this.node.tryGetContext("allowedCidr") ?? "0.0.0.0/0";

    if (!Number.isInteger(instanceCount) || instanceCount < 1) {
      throw new Error(
        `instanceCount must be a positive integer, got: ${instanceCount}`
      );
    }

    // パブリックサブネットのみの VPC。
    // インスタンスはパブリック IP を持ち直接インターネットへ出るため、NAT Gateway は不要（コスト削減）。
    const vpc = new ec2.Vpc(this, "VSCodeVPC", {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        {
          name: "Public",
          subnetType: ec2.SubnetType.PUBLIC,
        },
      ],
    });

    const securityGroup = new ec2.SecurityGroup(this, "VSCodeSecurityGroup", {
      vpc,
      description: "Allow inbound HTTPS access to code-server",
      allowAllOutbound: true,
    });
    securityGroup.addIngressRule(
      ec2.Peer.ipv4(allowedCidr),
      ec2.Port.tcp(8443),
      "code-server (HTTPS, password-authenticated)"
    );

    // Create multiple VSCode instances
    for (let i = 1; i <= instanceCount; i++) {
      const instance = new VSCodeInstance(this, `VSCodeInstance${i}`, {
        vpc,
        securityGroup,
        instanceType: ec2.InstanceType.of(
          ec2.InstanceClass.T3,
          ec2.InstanceSize.MEDIUM
        ),
        instanceNumber: i,
        volume: paramVolume,
        nvm: paramNvm,
        node: paramNode,
      });

      new cdk.CfnOutput(this, `InstanceID${i}`, {
        value: instance.instanceId,
      });

      new cdk.CfnOutput(this, `PublicIP${i}`, {
        value: instance.instancePublicIp,
      });

      new cdk.CfnOutput(this, `URL${i}`, {
        value: `https://${instance.instancePublicIp}:8443`,
      });

      new cdk.CfnOutput(this, `PasswordParameter${i}`, {
        value: instance.passwordParameterName,
      });
    }
  }
}
