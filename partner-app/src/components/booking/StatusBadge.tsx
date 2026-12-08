import React from "react";
import { Badge } from "../common/Badge";
import { BookingStatus, BookingLifecycleStatus, AssignmentStatus } from "../../types/booking";
import { useLanguage } from "../../context/LanguageContext";

interface StatusBadgeProps {
  status: BookingStatus | string;
  lifecycleStatus?: BookingLifecycleStatus | string;
  assignmentStatus?: AssignmentStatus | string;
  size?: "sm" | "md";
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  lifecycleStatus,
  assignmentStatus,
  size = "md",
}) => {
  const { translateStatus } = useLanguage();
  const config = translateStatus({
    status: String(status || ""),
    lifecycleStatus: lifecycleStatus ? String(lifecycleStatus) : undefined,
    assignmentStatus: assignmentStatus ? String(assignmentStatus) : undefined,
  });

  return (
    <Badge
      label={config.label}
      tone={config.tone}
      size={size}
      dot={config.dot}
    />
  );
};
