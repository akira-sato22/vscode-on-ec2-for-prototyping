# Visual Studio Code on EC2 (ハンズオン環境版)

このリポジトリは [aws-samples/vscode-on-ec2-for-prototyping](https://github.com/aws-samples/vscode-on-ec2-for-prototyping) をフォークし、**複数名にハンズオン環境を簡単に配布する**ことを目的にカスタマイズしたものです。

**オリジナル版のドキュメント**: [README.original.md](README.original.md) をご参照ください。

## 特徴

### 1. パブリックインターネットからパスワード認証でアクセス
AWSアカウントやSSMポートフォワーディングは不要です。参加者はブラウザで URL を開き、**インスタンスごとに個別のパスワード**を入力するだけで VSCode ([code-server](https://github.com/coder/code-server)) を利用できます。

- パスワードはインスタンス起動時に自動生成され、SSM Parameter Store (SecureString) に保存されます
- 通信は自己署名証明書による HTTPS で暗号化されます

### 2. インスタンス数のパラメータ化
参加人数に合わせて `instanceCount` パラメータでインスタンス数を指定できます。

### 3. インスタンスの削除機能
ハンズオン終了後は `cdk destroy` で全削除、または `instanceCount` を減らして再デプロイすることで一部のインスタンスだけ削除でき、無駄なランニングコストを避けられます。

### 4. 開発ツールのプリインストール
各インスタンスには以下がプリインストールされ、`ec2-user` で即座に利用可能です。インスタンスロールには AdministratorAccess 相当の権限が付与されているため、ハンズオン内で自由に AWS リソースを操作できます。

| カテゴリ | ツール |
|---|---|
| IaC | AWS CDK / Terraform / AWS SAM CLI |
| コンテナ | Docker / Docker Compose V2 |
| 言語・ランタイム | Node.js (nvm経由・バージョン指定可) / Python 3 & pip |
| その他 | AWS CLI / Git / code-server (ブラウザ版 VSCode) |

## アーキテクチャ

- パブリックサブネットのみの VPC(NAT Gateway なしでコスト削減)
- 各 EC2 インスタンス (デフォルト: t3.medium) にパブリック IP を付与
- code-server がポート **8443** で HTTPS + パスワード認証で待ち受け
- セキュリティグループのインバウンドは 8443 のみ許可(`allowedCidr` で接続元を制限可能)
- 管理者向けに SSM Session Manager でのアクセスも可能(トラブルシューティング用)

## 前提条件

- Node.js実行環境
- [`aws` コマンド](https://aws.amazon.com/jp/cli/) (AdministratorAccess相当の権限が必要)
- `git` コマンド
- `jq` コマンド (info.sh実行時に必要)

手元に環境を用意するのが難しい場合は [CloudShell](https://console.aws.amazon.com/cloudshell/home) でも実行可能です。

## インストール

### 1. リポジトリのクローン

```bash
git clone <このリポジトリのURL>
cd vscode-on-ec2-for-prototyping
```

### 2. 依存関係のインストール

```bash
npm ci
```

### 3. CDK Bootstrap(初回のみ)

```bash
npx cdk bootstrap
```

### 4. デプロイ

```bash
# cdk.json の instanceCount (デフォルト: 2) 台をデプロイ
npx cdk deploy

# 台数をコマンドラインで指定する場合(例: 5名分)
npx cdk deploy -c instanceCount=5
```

デプロイが完了すると、各インスタンスの Instance ID / Public IP / URL / パスワードの保存先が出力されます。

### 5. 接続情報の確認と配布

インスタンス起動から数分後(セットアップ完了後)に以下を実行すると、参加者に配布する URL とパスワードが一覧表示されます:

```bash
./info.sh
```

出力例:

```
Instance #1
  URL:      https://203.0.113.10:8443
  Password: a1b2c3d4e5f6a7b8

Instance #2
  URL:      https://203.0.113.11:8443
  Password: 9f8e7d6c5b4a3210
```

参加者はブラウザで URL を開き、パスワードを入力するだけで利用開始できます。

> **Note**: 自己署名証明書を使用しているため、初回アクセス時にブラウザの警告が表示されます。「詳細設定」→「アクセスする(安全ではありません)」で続行するよう参加者に案内してください。

## インスタンスの削除(コスト削減)

### 一部のインスタンスを削除

`instanceCount` を減らして再デプロイすると、番号の大きいインスタンスから削除されます:

```bash
# 5台 -> 2台に削減(Instance #3〜#5 が削除される)
npx cdk deploy -c instanceCount=2
```

### 全て削除

```bash
npx cdk destroy
```

## 設定のカスタマイズ

[cdk.json](cdk.json) の `context` セクション、または `cdk deploy -c <key>=<value>` で以下の値を変更できます:

| パラメータ | 説明 | デフォルト |
|---|---|---|
| `instanceCount` | デプロイするインスタンス数 | 2 |
| `allowedCidr` | code-server への接続を許可する CIDR | 0.0.0.0/0 |
| `region` | デプロイ先リージョン | ap-northeast-1 |
| `volume` | EC2インスタンスのストレージサイズ(GB) | 128 |
| `nvm` | nvmのバージョン | 0.39.7 |
| `node` | Node.jsのバージョン | 20.11.0 |

## セキュリティ上の注意

このスタックはハンズオン・プロトタイピング用途を想定しています。本番用途には使用しないでください。

- **インスタンスはインターネットに公開されます**。可能であれば `allowedCidr` で会場・社内ネットワークの CIDR に接続元を制限してください
- インスタンスロールには **AdministratorAccess 相当の権限**が付与されています。ハンズオン終了後は速やかに環境を削除してください
- パスワードは SSM Parameter Store に SecureString として保存されます。取得には `ssm:GetParameter` 権限が必要です

## トラブルシューティング

### VSCode (code-server) に接続できない場合

セットアップ(UserData)の完了まで、インスタンス起動から数分かかります。それでも接続できない場合:

1. マネージメントコンソールから対象インスタンスに Session Manager で接続
2. 以下のコマンドでログを確認:

```bash
sudo cat /var/log/cloud-init-output.log
sudo systemctl status code-server@ec2-user
```

3. [こちらのIssue](https://github.com/amazonlinux/amazon-linux-2023/issues/397) の dnf キャッシュ問題が発生している場合は、以下を実行:

```bash
sudo dnf clean all
curl -fsSL https://code-server.dev/install.sh | sudo sh
sudo systemctl restart code-server@ec2-user
```

### パスワードが表示されない場合

`./info.sh` で「まだ生成されていません」と表示される場合は、UserData の実行完了前です。数分待ってから再実行してください。

## 参考情報

- オリジナル版のREADME: [README.original.md](README.original.md)
- オリジナルリポジトリ: [aws-samples/vscode-on-ec2-for-prototyping](https://github.com/aws-samples/vscode-on-ec2-for-prototyping)
- code-server: [coder/code-server](https://github.com/coder/code-server)

## セキュリティ

セキュリティに関する情報は [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications) をご覧ください。

## ライセンス

このライブラリはMIT-0ライセンスの下でライセンスされています。詳細はLICENSEファイルをご覧ください。
