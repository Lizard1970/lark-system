package com.example.lark.dto;

import jakarta.validation.constraints.NotNull;
import lombok.Data;

/** 转派请求体：POST /ticket/{id}/transfer */
@Data
public class TicketTransferDTO {

    @NotNull(message = "请选择转派的处理人")
    private Long handlerId;

    /** 转派说明，可空 */
    private String remark;
}
