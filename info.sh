#!/bin/bash
#
# デプロイ済みの各インスタンスの接続情報 (URL / パスワード) を一覧表示します。
# ハンズオン参加者への配布にご利用ください。
#
# Usage: ./info.sh

STACK_NAME="VscodeOnEc2ForPrototypingStack"
REGION=$(jq -r '.context.region // "ap-northeast-1"' cdk.json 2>/dev/null)
REGION=${REGION:-ap-northeast-1}

STACK=$(aws cloudformation describe-stacks --region "$REGION" --stack-name "$STACK_NAME" 2>&1)
if [ $? -ne 0 ]; then
  echo "Error: CloudFormation stack '$STACK_NAME' does not exist in region '$REGION'."
  echo ""
  echo "Please deploy the stack first:"
  echo "  npx cdk deploy"
  exit 1
fi

INSTANCE_NUMBERS=$(echo "$STACK" | jq -r '.Stacks[0].Outputs[] | select(.OutputKey | startswith("InstanceID")) | .OutputKey | ltrimstr("InstanceID")' | sort -n)

if [ -z "$INSTANCE_NUMBERS" ]; then
  echo "Error: No instances found in stack outputs."
  exit 1
fi

echo "=============================================="
echo " VSCode on EC2 - 接続情報"
echo "=============================================="
echo ""

for N in $INSTANCE_NUMBERS; do
  PUBLIC_IP=$(echo "$STACK" | jq -r ".Stacks[0].Outputs[] | select(.OutputKey == \"PublicIP${N}\") | .OutputValue")
  PASSWORD=$(aws ssm get-parameter \
    --region "$REGION" \
    --name "/vscode-on-ec2/instance-${N}/password" \
    --with-decryption \
    --query "Parameter.Value" \
    --output text 2>/dev/null)

  if [ -z "$PASSWORD" ]; then
    PASSWORD="(まだ生成されていません。インスタンス起動から数分お待ちください)"
  fi

  echo "Instance #${N}"
  echo "  URL:      https://${PUBLIC_IP}:8443"
  echo "  Password: ${PASSWORD}"
  echo ""
done

echo "----------------------------------------------"
echo "※ 自己署名証明書を使用しているため、ブラウザで警告が表示されます。"
echo "  「詳細設定」->「アクセスする」で続行してください。"
