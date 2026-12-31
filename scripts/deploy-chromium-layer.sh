#!/bin/bash
set -e

# Chromium Layer Deployment Script for AWS Lambda
# https://github.com/Sparticuz/chromium/tree/master/examples/serverless-with-preexisting-lambda-layer
# Deploys both x64 and arm64 layers automatically
# Auto-detects compatible Chromium version from installed Puppeteer

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m'

# Default values
PROFILE=""
REGION="eu-west-1"
CHROMIUM_VERSION=""

usage() {
    echo "Usage: $0 [OPTIONS]"
    echo ""
    echo "Deploy Chromium layer (x64 + arm64) for AWS Lambda"
    echo ""
    echo "OPTIONS:"
    echo "  -p, --profile PROFILE     AWS profile to use"
    echo "  -r, --region REGION       AWS region (default: eu-west-1)"
    echo "  -c, --chromium VERSION    Chromium version (default: auto-detected)"
    echo "  -h, --help                Show this help message"
    echo ""
    echo "EXAMPLES:"
    echo "  $0                                    # Auto-detect chromium version"
    echo "  $0 --profile myprofile --region us-east-1"
    echo "  $0 --chromium 158.0.1                 # Force specific version"
    exit 0
}

# Parse arguments
while [[ $# -gt 0 ]]; do
    case $1 in
        -p|--profile) PROFILE="$2"; shift 2 ;;
        -r|--region) REGION="$2"; shift 2 ;;
        -c|--chromium) CHROMIUM_VERSION="$2"; shift 2 ;;
        -h|--help) usage ;;
        *) echo -e "${RED}Unknown option: $1${NC}"; usage ;;
    esac
done

# AWS CLI options
AWS_OPTS=""
[[ -n "$PROFILE" ]] && AWS_OPTS="--profile $PROFILE"

# Get AWS Account ID
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text $AWS_OPTS)
BUCKET_NAME="chromium-layers-${ACCOUNT_ID}"

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE} Chromium Layer Deployment ${NC}"
echo -e "${BLUE}========================================${NC}"
echo "Profile: ${PROFILE:-default}"
echo "Region: $REGION"
echo "Account: $ACCOUNT_ID"
echo

# Newest @sparticuz/chromium release with the same Chrome major as the installed Puppeteer
if [[ -z "$CHROMIUM_VERSION" ]]; then
    CHROME_MAJOR=$(node --input-type=module -e 'import { PUPPETEER_REVISIONS as r } from "puppeteer-core"; console.log(r.chrome.split(".")[0])')
    CHROMIUM_VERSION=$(npm view "@sparticuz/chromium@${CHROME_MAJOR}" version --json | node -p '[JSON.parse(require("fs").readFileSync(0))].flat().pop()')
fi

echo -e "${GREEN}Using Chromium: $CHROMIUM_VERSION${NC}"
echo

# Create S3 bucket if needed
echo -e "${YELLOW}Setting up S3 bucket...${NC}"
if ! aws s3 ls "s3://${BUCKET_NAME}" $AWS_OPTS 2>/dev/null; then
    echo "Creating bucket: ${BUCKET_NAME}"
    if [ "${REGION}" = "us-east-1" ]; then
        aws s3 mb "s3://${BUCKET_NAME}" $AWS_OPTS
    else
        aws s3 mb "s3://${BUCKET_NAME}" --region "${REGION}" $AWS_OPTS
    fi
fi

# Deploy both architectures
LAYER_ARNS=()
for ARCH in x64 arm64; do
    echo
    echo -e "${BLUE}>>> Deploying $ARCH architecture${NC}"
    
    LAYER_ZIP="chromium-v${CHROMIUM_VERSION}-layer.${ARCH}.zip"
    DOWNLOAD_URL="https://github.com/Sparticuz/chromium/releases/download/v${CHROMIUM_VERSION}/${LAYER_ZIP}"
    
    # Download
    echo -e "${YELLOW}Downloading ${LAYER_ZIP}...${NC}"
    if ! curl -L -f -o "${LAYER_ZIP}" "${DOWNLOAD_URL}" 2>/dev/null; then
        echo -e "${RED}Failed to download ${ARCH} layer${NC}"
        exit 1
    fi
    
    # Upload to S3
    S3_KEY="chromium-layers/${LAYER_ZIP}"
    echo -e "${YELLOW}Uploading to S3...${NC}"
    aws s3 cp "${LAYER_ZIP}" "s3://${BUCKET_NAME}/${S3_KEY}" --region "${REGION}" $AWS_OPTS
    
    # Publish layer
    [[ "$ARCH" == "arm64" ]] && LAMBDA_ARCH="arm64" || LAMBDA_ARCH="x86_64"
    # Use consistent naming: chromium for x64 (main), chromium-arm64 for arm64
    [[ "$ARCH" == "x64" ]] && LAYER_NAME="chromium" || LAYER_NAME="chromium-arm64"
    
    echo -e "${YELLOW}Publishing Lambda layer...${NC}"
    LAYER_RESPONSE=$(aws lambda publish-layer-version \
        --layer-name "$LAYER_NAME" \
        --description "Chromium v${CHROMIUM_VERSION} (${ARCH})" \
        --content "S3Bucket=${BUCKET_NAME},S3Key=${S3_KEY}" \
        --compatible-runtimes "nodejs20.x" "nodejs22.x" "nodejs24.x" "nodejs26.x" \
        --compatible-architectures "$LAMBDA_ARCH" \
        --region "${REGION}" $AWS_OPTS)
    
    LAYER_ARN=$(echo "${LAYER_RESPONSE}" | grep -o '"LayerVersionArn": "[^"]*' | cut -d'"' -f4)
    LAYER_VERSION=$(echo "${LAYER_RESPONSE}" | grep -o '"Version": [0-9]*' | cut -d' ' -f2 | tr -d ',')
    
    LAYER_ARNS+=("$LAYER_ARN")
    
    echo -e "${GREEN}Published: $LAYER_ARN${NC}"
    
    # Cleanup S3 (layers are free, S3 storage is not)
    echo -e "${YELLOW}Cleaning up S3...${NC}"
    aws s3 rm "s3://${BUCKET_NAME}/${S3_KEY}" --region "${REGION}" $AWS_OPTS
    
    # Cleanup local file
    rm -f "${LAYER_ZIP}"
done

echo
echo -e "${GREEN}========================================${NC}"
echo -e "${GREEN} Deployment Complete! ${NC}"
echo -e "${GREEN}========================================${NC}"

# Update .env file
echo -e "${YELLOW}Updating .env file...${NC}"

# Remove existing chromium entries
if [ -f ".env" ]; then
    sed -i.bak '/^CHROMIUM_LAYER_ARN/d' .env
    sed -i.bak '/^CHROMIUM_VERSION/d' .env
    rm -f .env.bak
fi

# Use x64 as default layer (most common)
X64_ARN="${LAYER_ARNS[0]:-}"
ARM64_ARN="${LAYER_ARNS[1]:-}"

echo "CHROMIUM_LAYER_ARN=${X64_ARN}" >> .env
echo "CHROMIUM_LAYER_ARN_ARM64=${ARM64_ARN}" >> .env
echo "CHROMIUM_VERSION=${CHROMIUM_VERSION}" >> .env

echo
echo "Layer ARNs saved to .env:"
echo "  CHROMIUM_LAYER_ARN=${X64_ARN}"
echo "  CHROMIUM_LAYER_ARN_ARM64=${ARM64_ARN}"
echo "  CHROMIUM_VERSION=${CHROMIUM_VERSION}"
echo
echo -e "${BLUE}Usage in serverless.yml:${NC}"
echo '  layers:'
echo '    - ${env:CHROMIUM_LAYER_ARN}'
