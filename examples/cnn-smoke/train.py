from __future__ import annotations

import argparse
import json
import random
from pathlib import Path

try:
    import torch
    from torch import nn
    from torch.utils.data import DataLoader, Subset
    from torch.utils.tensorboard import SummaryWriter
    from torchvision import datasets, transforms
except ImportError as exc:
    raise SystemExit(
        "Missing dependencies. Activate the remote virtual environment and install "
        "requirements.txt before running train.py."
    ) from exc


RUN_MARKER = "cnn-smoke-v2"
DEFAULT_SEED = 42


class SimpleCNN(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(1, 32, kernel_size=3, padding=1),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(kernel_size=2),
            nn.Conv2d(32, 64, kernel_size=3, padding=1),
            nn.ReLU(inplace=True),
            nn.MaxPool2d(kernel_size=2),
        )
        self.classifier = nn.Sequential(
            nn.Flatten(),
            nn.Linear(64 * 7 * 7, 128),
            nn.ReLU(inplace=True),
            nn.Linear(128, 10),
        )

    def forward(self, images: torch.Tensor) -> torch.Tensor:
        features = self.features(images)
        return self.classifier(features)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="MNIST CNN smoke test")
    parser.add_argument("--epochs", type=int, default=1)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--train-subset", type=int, default=5000)
    parser.add_argument("--val-subset", type=int, default=1000)
    parser.add_argument("--device", choices=["cpu"], default="cpu")
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    return parser.parse_args()


def set_seed(seed: int) -> None:
    random.seed(seed)
    torch.manual_seed(seed)
    torch.use_deterministic_algorithms(True, warn_only=True)


def load_datasets(train_subset: int, val_subset: int) -> tuple[Subset, Subset]:
    if train_subset <= 0 or val_subset <= 0:
        raise SystemExit("Subset sizes must be positive integers.")

    data_root = Path("data")
    transform = transforms.ToTensor()

    try:
        train_dataset = datasets.MNIST(
            root=data_root, train=True, download=True, transform=transform
        )
        val_dataset = datasets.MNIST(
            root=data_root, train=False, download=True, transform=transform
        )
    except Exception as exc:
        raise SystemExit(f"Failed to download or load MNIST dataset: {exc}") from exc

    if train_subset > len(train_dataset):
        raise SystemExit(
            f"train_subset={train_subset} exceeds available samples={len(train_dataset)}"
        )
    if val_subset > len(val_dataset):
        raise SystemExit(
            f"val_subset={val_subset} exceeds available samples={len(val_dataset)}"
        )

    return (
        Subset(train_dataset, range(train_subset)),
        Subset(val_dataset, range(val_subset)),
    )


def make_loader(dataset: Subset, batch_size: int, shuffle: bool, seed: int) -> DataLoader:
    generator = torch.Generator()
    generator.manual_seed(seed)
    return DataLoader(
        dataset,
        batch_size=batch_size,
        shuffle=shuffle,
        num_workers=0,
        generator=generator,
    )


def train_one_epoch(
    model: nn.Module,
    loader: DataLoader,
    criterion: nn.Module,
    optimizer: torch.optim.Optimizer,
    device: torch.device,
) -> tuple[float, float]:
    model.train()
    total_loss = 0.0
    total_correct = 0
    total_samples = 0

    for images, labels in loader:
        images = images.to(device)
        labels = labels.to(device)

        optimizer.zero_grad(set_to_none=True)
        logits = model(images)
        loss = criterion(logits, labels)
        loss.backward()
        optimizer.step()

        total_loss += loss.item() * labels.size(0)
        total_correct += (logits.argmax(dim=1) == labels).sum().item()
        total_samples += labels.size(0)

    return total_loss / total_samples, total_correct / total_samples


@torch.no_grad()
def evaluate(
    model: nn.Module,
    loader: DataLoader,
    criterion: nn.Module,
    device: torch.device,
) -> tuple[float, float]:
    model.eval()
    total_loss = 0.0
    total_correct = 0
    total_samples = 0

    for images, labels in loader:
        images = images.to(device)
        labels = labels.to(device)

        logits = model(images)
        loss = criterion(logits, labels)

        total_loss += loss.item() * labels.size(0)
        total_correct += (logits.argmax(dim=1) == labels).sum().item()
        total_samples += labels.size(0)

    return total_loss / total_samples, total_correct / total_samples


def main() -> None:
    args = parse_args()
    set_seed(args.seed)

    project_root = Path.cwd()
    checkpoints_dir = project_root / "checkpoints"
    runs_dir = project_root / "runs" / "latest"
    metrics_path = project_root / "metrics.json"
    checkpoints_dir.mkdir(parents=True, exist_ok=True)
    runs_dir.mkdir(parents=True, exist_ok=True)

    device = torch.device(args.device)
    print(f"[{RUN_MARKER}] Starting smoke run on device={device}")

    train_dataset, val_dataset = load_datasets(args.train_subset, args.val_subset)
    train_loader = make_loader(train_dataset, args.batch_size, shuffle=True, seed=args.seed)
    val_loader = make_loader(val_dataset, args.batch_size, shuffle=False, seed=args.seed)

    model = SimpleCNN().to(device)
    criterion = nn.CrossEntropyLoss()
    optimizer = torch.optim.Adam(model.parameters(), lr=1e-3)
    writer = SummaryWriter(log_dir=str(runs_dir))

    train_loss = train_acc = val_loss = val_acc = 0.0
    for epoch in range(1, args.epochs + 1):
        train_loss, train_acc = train_one_epoch(
            model, train_loader, criterion, optimizer, device
        )
        val_loss, val_acc = evaluate(model, val_loader, criterion, device)

        print(
            f"[{RUN_MARKER}] epoch={epoch} "
            f"train_loss={train_loss:.4f} train_acc={train_acc:.4f} "
            f"val_loss={val_loss:.4f} val_acc={val_acc:.4f}"
        )
        writer.add_scalar("loss/train", train_loss, epoch)
        writer.add_scalar("accuracy/train", train_acc, epoch)
        writer.add_scalar("loss/val", val_loss, epoch)
        writer.add_scalar("accuracy/val", val_acc, epoch)

    writer.close()

    checkpoint_path = checkpoints_dir / "last.pt"
    torch.save(
        {
            "model_state_dict": model.state_dict(),
            "run_marker": RUN_MARKER,
            "seed": args.seed,
            "epochs": args.epochs,
        },
        checkpoint_path,
    )

    metrics = {
        "run_marker": RUN_MARKER,
        "device": args.device,
        "epochs": args.epochs,
        "batch_size": args.batch_size,
        "train_subset": args.train_subset,
        "val_subset": args.val_subset,
        "seed": args.seed,
        "train_loss": train_loss,
        "train_accuracy": train_acc,
        "val_loss": val_loss,
        "val_accuracy": val_acc,
        "checkpoint_path": str(checkpoint_path),
        "tensorboard_logdir": str(runs_dir),
    }
    metrics_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
    print(f"[{RUN_MARKER}] Wrote metrics to {metrics_path}")
    print(f"[{RUN_MARKER}] Saved checkpoint to {checkpoint_path}")


if __name__ == "__main__":
    main()
